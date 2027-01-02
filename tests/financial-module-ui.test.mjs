import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../financial-module.js", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const themeCss = readFileSync(new URL("../assets/pest-ui-theme.css", import.meta.url), "utf8");
const apiSource = readFileSync(new URL("../financial-api.js", import.meta.url), "utf8");
const crmSource = readFileSync(new URL("../pest-crm-module.js", import.meta.url), "utf8");
const reportsSource = source.slice(source.indexOf("const renderReports=()=>"), source.indexOf("const accountAnalysisLabelForParty"));
const custodyRules = JSON.parse(readFileSync(new URL("../firebase-rules/Pest-Platform-Firebase-Rules-Custody-v15-Financial-Reversal-Protection.json", import.meta.url), "utf8"));


test("duplicate invoices expose the original document and permanent delete removes stale invoice fingerprints", () => {
  assert.match(apiSource, /duplicateOf:document\.duplicateOf\|\|record\.duplicateOf\|\|""/);
  assert.match(apiSource, /if\(res==="document"\)/);
  assert.match(apiSource, /requireFinanceArea\("review","view"\)/);
  assert.match(source, /const loadDuplicateSource=async invoiceDoc=>/);
  assert.match(source, /\?resource=document&id=/);
  assert.match(source, /renderDuplicateSourcePanel\(selected\)/);
  assert.match(source, /button\('عرض الأصل'/);
  assert.match(source, /button\("حذف الأصل نهائيًا"/);
  assert.match(apiSource, /"cancelled","canceled","deleted"/);
  assert.match(source, /const removeInvoiceAttachmentsBeforeDelete=async doc=>/);
  assert.match(source, /الحذف النهائي للفاتورة/);
  assert.match(apiSource, /updates\["documents\/"\+docId\]=null/);
  assert.match(apiSource, /updates\["reviewQueue\/"\+docId\]=null/);
  assert.match(apiSource, /updates\["documentFingerprints\/"\+previous\.fingerprint\]=null/);
  assert.match(apiSource, /delete_invoice_permanently/);
  assert.match(apiSource, /invoice_duplicate_detected_before_post/);
  assert.match(source, /includes\("الفاتورة مكررة ومربوطة بالمستند"\)/);
  assert.match(source, /await loadDuplicateSource\(current\)/);
});

test("account analysis drills from account balance to analytical source and posted journal lines", () => {
  assert.ok(source.includes('accountAnalysis:"reports"'));
  assert.ok(source.includes("['accountAnalysis','تحليل الحسابات','Account Analysis']"));
  assert.ok(source.includes("const accountAnalysisLines=accountAnalysisData?balanceFlat.filter"));
  assert.ok(source.includes("const counterparts=journalLines.filter"));
  assert.ok(source.includes("party|'+type+'|'+id"));
  assert.ok(source.includes("accountAnalysisDistributedNet-accountAnalysisTotalNet"));
  assert.ok(source.includes("onClick:()=>openStatementJournal(line.journalId)"));
  assert.ok(source.includes("statementAttachmentAction(line)"));
  assert.ok(source.includes("const renderAccountAnalysis=()=>{"));
  assert.ok(source.includes("if(tab==='accountAnalysis')content=renderAccountAnalysis()"));
});

test("finance module export version must match the version requested by the loader", () => {
  const requestedBuild = /const FINANCE_MODULE_BUILD='([^']+)'/.exec(indexHtml)?.[1];
  const exportedBuild = /window\.PEST_FINANCE_MODULE_VERSION="([^"]+)"/.exec(source)?.[1];
  assert.ok(requestedBuild, "finance loader build identifier must be present");
  assert.ok(exportedBuild, "finance module must export its build identifier");
  assert.equal(exportedBuild, requestedBuild, "loader and module build identifiers must match");
});

test("finance module loader retries app, document and origin asset paths and validates the module version", () => {
  assert.match(indexHtml, /const appScript=Array\.from\(document\.scripts\)\.find/);
  assert.ok(indexHtml.includes("filename.startsWith('app.')&&filename.endsWith('.js')"));
  assert.match(indexHtml, /const candidateUrls=\[\],seenUrls=new Set\(\)/);
  assert.match(indexHtml, /addCandidate\(appScript&&appScript\.src\)/);
  assert.match(indexHtml, /addCandidate\(document\.baseURI\|\|window\.location\.href\)/);
  assert.match(indexHtml, /new URL\('\/financial-module\.js',window\.location\.origin\)/);
  assert.match(indexHtml, /const tryNextCandidate=\(\)=>\{/);
  assert.ok(indexHtml.includes("failAttempt('تم تحميل ملف بإصدار غير مطابق من: '+new URL(target).pathname)"));
  assert.match(indexHtml, /currentTimer=window\.setTimeout\(/);
  assert.match(indexHtml, /window\.PEST_FINANCE_MODULE_VERSION===FINANCE_MODULE_BUILD/);
  assert.match(indexHtml, /تعذر تحميل مكوّن الحسابات من مسارات النشر المتاحة/);
  assert.match(indexHtml, /useState\(\(\)=>window\.PEST_FINANCE_MODULE_VERSION===FINANCE_MODULE_BUILD\?window\.PEST_FINANCE_MODULE:null\)/);
});

test("financial tables align RTL amounts below matching headers", () => {
  assert.match(source, /className:'pest-finance-workspace p-2 md:p-3 space-y-2'/);
  assert.match(source, /\.pest-finance-workspace\[dir="rtl"\] table\{direction:rtl!important;text-align:right!important;\}/);
  assert.match(source, /table td\[class~="text-end"\]\{direction:ltr!important;text-align:right!important;white-space:nowrap;font-variant-numeric:tabular-nums;\}/);
  assert.match(source, /className:'sticky top-0 z-10 bg-slate-50 '\+\(options&&options\.compact\?'px-2 py-2 text-xs':'p-3'\)\+' whitespace-nowrap text-right align-middle font-extrabold text-slate-600 border-b border-slate-200'/);
  assert.ok(source.includes("dir:rtl?'rtl':'ltr','data-pest-grid-journal-filters':options&&options.journalLineFilters?'true':undefined,className:'w-full '"));
});

test("all shared financial sections have individual collapse and expand buttons", () => {
  assert.match(source, /const \[collapsedPanels,setCollapsedPanels\]=React\.useState\(\{\}\)/);
  assert.match(source, /const panel=\(title,sub,child,options\)=>\{/);
  assert.match(source, /aria-expanded':!collapsed/);
  assert.match(source, /expandedByDefault=Boolean\(options&&options\.expandedByDefault\),collapsed=forceExpandAllFinancialPanels\?false:\(collapsedPanels\[panelKey\]===undefined\?\!expandedByDefault:Boolean\(collapsedPanels\[panelKey\]\)/);
  assert.match(source, /setCollapsedPanels\(previous=>Object\.assign\(\{\},previous,\{\[panelKey\]:!collapsed\}\)\)/);
  assert.match(source, /collapsed\?null:h\('div',\{className:'mt-3 min-w-0'\},child\)/);
  assert.match(source, /collapsed\?t\('إظهار القسم','Show section'\):t\('إخفاء القسم','Hide section'\)/);
});

test("unified account statement selects only chart accounts in hierarchical order and exports the same ledger", () => {
  const statementStart=source.indexOf("const renderPartyStatements = function() {");
  const statementEnd=source.indexOf("const renderPartnerCurrent=()=>{",statementStart);
  const statement=source.slice(statementStart,statementEnd);
  assert.match(statement, /const accountTreeOptions=/);
  assert.match(statement, /appendAccountTree/);
  assert.match(statement, /select\("نوع كشف الحساب",selectedCode/);
  assert.match(statement, /const movementTableRows=movementRows\.map/);
  assert.match(statement, /openStatementJournal\(line\.journalId\)/);
  assert.match(statement, /statementAttachmentAction\(line\)/);
  assert.match(statement, /الرصيد الافتتاحي/);
  assert.match(statement, /الرصيد الختامي/);
  assert.match(statement, /book_append_sheet\(workbook,sheet,"كشف الحساب"\)/);
  assert.match(statement, /select\("طبيعة العرض",partyStatementView/);
  assert.match(statement, /const hasAnalyticalSubledger=/);
  assert.match(statement, /const analyticPartyRows=/);
  assert.match(statement, /showAnalyticBalances/);
  assert.match(statement, /book_append_sheet\(workbook,balanceSheet,"أرصدة الأطراف"\)/);
  assert.match(statement, /إجمالي الحساب/);
  assert.match(statement, /makeSheetName\("طرف_/);

  assert.doesNotMatch(statement, /typeOptions/);
});

test("account statements filter movements and balances by a selected analytic party while keeping all parties when the filter is empty", () => {
  const statementStart=source.indexOf("const renderPartyStatements = function() {");
  const statementEnd=source.indexOf("const renderPartnerCurrent=()=>{",statementStart);
  const statement=source.slice(statementStart,statementEnd);
  assert.match(source, /partyStatementAnalyticParty,setPartyStatementAnalyticParty/);
  assert.match(statement, /const showAnalyticalPartyFilter=/);
  assert.match(statement, /select\("الطرف المرتبط بالحساب",partyStatementFilterValue/);
  assert.match(statement, /account-statement-analytic-party-/);
  assert.match(statement, /const statementRows=partyStatementFilterValue/);
  assert.match(statement, /statementPartyInfoForLine\(line\)\.key===partyStatementFilterValue/);
  assert.match(statement, /:allStatementRows;/);
  assert.match(statement, /if\(hasAnalyticalSubledger&&!partyStatementFilterValue\)/);
  assert.match(statement, /setPartyStatementAnalyticParty\(\{accountCode:value,value:""\}\)/);
});

test("balance sheet retains invoice diagnostics and hides warehouse-to-GL reconciliation", () => {
  assert.match(source, /invoicePostingReconciliationPanel\(\)/);
  assert.doesNotMatch(source, /const inventoryReconciliationPanel=\(\)=>\{/);
  assert.doesNotMatch(source, /inventoryReconciliationPanel\(\)/);
});

test("invoice diagnostics link to status-appropriate decision screens", () => {
  assert.match(source, /onClick:\(\)=>void openInvoiceDiagnostic\(row\)/);
  assert.match(source, /const openInvoiceDiagnostic=async diagnostic=>\{/);
  assert.match(source, /setTab\('review'\);await openReviewItem\(doc\)/);
  assert.match(source, /setInvoiceDecisionDoc\(doc\);setTab\('invoices'\)/);
  assert.match(source, /openJournalModal\(diagnostic\.journal\)/);
});

test("financial Excel exports use a consistent formatted RTL report sheet", () => {
  assert.match(source, /fgColor:\{rgb:"17365D"\}/);
  assert.match(source, /fgColor:\{rgb:"1F4E78"\}/);
  assert.match(source, /sheet\["!autofilter"\]/);
  assert.match(source, /sheet\["!views"\]=\[\{RTL:Boolean\(rtl\),state:"frozen"/);
});

test("invoice-source journals support reversal and deletion from journal detail", () => {
  assert.match(source, /posted&&\(manual\|\|draft\.sourceType==='invoice'\)&&canFinance\('journal','add'\)/);
  assert.match(source, /statementJournalReversible=Boolean\(statementJournalManual\|\|statementJournal&&statementJournal\.sourceType==='invoice'\)/);
  assert.match(source, /حذف القيد ومصدره/);
});

test("application loader requests the exact financial module build declared by the module", () => {
  const appHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const version = source.match(/window\.PEST_FINANCE_MODULE_VERSION="([^"]+)"/);
  const expected = appHtml.match(/const FINANCE_MODULE_BUILD='([^']+)'/);
  assert.ok(version, "financial module must declare its build version");
  assert.ok(expected, "application shell must declare the required financial module version");
  assert.equal(expected[1], version[1], "application shell and financial module version must match");
});


test("financial reports compare control-account debit and credit movements to analytical subledger lines", () => {
  assert.match(source, /const controlSubledgerAuditRows=accounts\.filter\(account=>account\.subledgerType/);
  assert.match(source, /const controlSubledgerMismatchCount=controlSubledgerAuditRows\.filter/);
  assert.match(source, /مطابقة الحسابات الرقابية مع الأستاذ المساعد/);
  assert.doesNotMatch(reportsSource, /controlSubledgerIntegrityPanel\(\)/);
  assert.match(source, /row\.account\.subledgerType/);
});


test("financial reports validate critical balance-sheet and tax control account classifications", () => {
  assert.match(source, /const criticalAccountConfiguration=\[/);
  assert.match(source, /\{code:"1300",type:"asset",nature:"debit",label:"المخزون"\}/);
  assert.match(source, /\{code:"1410",type:"asset",nature:"debit",label:"ضريبة القيمة المضافة - مدخلات"\}/);
  assert.match(source, /\{code:"2110",type:"liability",nature:"credit",label:"ضريبة القيمة المضافة - مخرجات"\}/);
  assert.match(source, /\{code:"281",type:"liability",nature:"credit",subledgerType:"vendor",label:"الموردون"\}/);
  assert.match(source, /const criticalAccountMismatchCount=/);
  assert.match(source, /\{code:"2150",type:"liability",nature:"credit",subledgerType:"financingParty",label:"تمويل وقروض من الشركاء والغير"\}/);
  assert.doesNotMatch(reportsSource, /criticalAccountIntegrityPanel\(\)/);
});


test("inventory balances and movement rows are both loaded into financial module state", () => {
  assert.match(source, /setMaster\(previous=>Object\.assign\(\{\},previous,\{inventory:Object\.assign\(\{\},previous\.inventory\|\|\{\},\{\.\.\.inventory,balances:inventory\.balances\|\|previous\.inventory&&previous\.inventory\.balances\|\|\{\},movements:inventory\.movements\|\|\{\}\}\)\}\)\)/);
  assert.match(source, /tab==='inventory'\|\|tab==='inventoryMovements'\|\|\(tab==='reports'&&report==='balance'\)/);
  assert.match(source, /tab==='inventory'\|\|tab==='inventoryMovements'/);
});


test("balance sheet reconciles invoice statuses and posted journals against inventory, supplier and VAT control accounts", () => {
  assert.match(source, /const invoicePostingReconciliationPanel=\(\)=>\{/);
  assert.match(source, /const unpostedInvoiceTotal=/);
  assert.match(source, /حالة الفاتورة مرحّلة لكن القيد المرحّل المرتبط بها غير موجود/);
  assert.match(source, /لا يوجد طرف دائن على حساب الموردين 281/);
  assert.match(source, /لا يوجد قيد على 1410/);
  assert.match(source, /لا يوجد قيد على 2110/);
  assert.match(source, /invoicePostingReconciliationPanel\(\)/);
});


test("financial reports and individual tables have Excel and PDF export controls for partial-screen export", () => {
  assert.match(source, /const exportSectionContent=\(sourceNode,format\)=>\{/);
  assert.match(source, /data-pest-export-scope':'panel'/);
  assert.match(source, /data-pest-export-scope':'table'/);
  assert.match(source, /تصدير الجزء المحدد إلى Excel/);
  assert.match(source, /تصدير الجزء المحدد إلى PDF/);
  assert.match(source, /Excel\.utils\.book_append_sheet/);
  assert.match(source, /printWindow\.print\(\)/);
  assert.match(source, /تصدير جميع القوائم إلى ملف Excel واحد/);
  assert.match(source, /data-pest-export-scope':'all-statements'/);
  assert.match(source, /sheetNameCounts/);
  assert.match(source, /cleanSheetBase/);
});

test("daily journal rows show a permission-gated unpost button beside Open Journal", () => {
  assert.match(source, /button\('فتح القيد',\(\)=>openJournalModal\(x\),'muted'\)/);
  assert.match(source, /posted&&canFinance\('journal','delete'\)&&canFinance\('review','edit'\)/);
  assert.match(source, /void unpostJournalDocument\(x\)/);
  assert.match(source, /action:'unpostJournal'/);
  assert.match(source, /إعادة المستند إلى المراجعة/);
});

test("all journal rows expose delete or cancel-impact action, including source-generated posted entries", () => {
  assert.match(source, /button\(posted&&!manual\?'حذف القيد ومصدره':'حذف القيد',\(\)=>void deleteJournalDocument\(draft\)/);
  assert.match(source, /حذف القيد نهائيًا/);
  assert.match(source, /لن يمنع وجود حركات مخزنية لاحقة تنفيذ الحذف/);
  assert.doesNotMatch(source, /سيُنشأ قيد عكسي بانتظار المراجعة/);
  assert.match(source, /linkedRefs=/);
  assert.match(source, /سيتم حذف القيد الأصلي وكل القيود المرتبطة به/);

});


test("journal entry account, cost center and analytic party fields support typing to search, and journals can add extra lines", () => {
  assert.match(source, /const searchablePicker=/);
  assert.match(source, /ابحث بالاسم أو الكود/);
  assert.match(source, /searchablePickerWithAdd\('الحساب'/);
  assert.match(source, /searchablePickerWithAdd\('مركز التكلفة'/);
  assert.match(source, /analyticPickerWithAdd\('الطرف التحليلي — '/);
  assert.match(source, /＋ إضافة سطر جديد/);
  assert.match(source, /journal\.lines\.length<=2/);
});



test("bank journal rows provide a cheque number and explicit per-line lookup beside each bank account", () => {
  const start=source.indexOf("const renderJournal = function() {");
  const end=source.indexOf("const renderOpeningBalances=",start);
  const journal=source.slice(start,end);
  assert.match(journal,/checkJournalLineCheque=async index=>/);
  assert.match(journal,/lookupChequeMatch/);
  assert.match(journal,/String\(line\.accountCode\|\|''\)==='1120'\?h\('div'/);
  assert.match(journal,/field\('رقم الشيك',line\.checkNumber/);
  assert.match(journal,/button\([^\n]*'فحص'/);
  assert.match(journal,/const chequeMatchKey=String\(index\)/);
  assert.match(journal,/group-hover:block group-focus:block/);
  assert.match(journal,/عرض نتيجة فحص الشيك/);
  assert.doesNotMatch(journal,/تم فحص الشيك '\+String\(line\.checkNumber/);
  assert.match(journal,/applyJournalChequeNotice=editAfterClose=>/);
  assert.match(journal,/button\('إغلاق'/);
  assert.match(journal,/button\('تعديل'/);
  assert.match(journal,/pest-journal-form/);
  assert.match(journal,/لم يتم الحفظ أو الترحيل/);
  assert.match(journal,/counterpartAction="created"/);
  assert.match(journal,/counterpartAction="updated"/);
});

test("journal entry lines remain on one horizontal row and scroll horizontally on narrow screens", () => {
  const journal = source.slice(source.indexOf("const renderJournal = function() {"), source.indexOf("const renderOpeningBalances="));
  assert.match(journal, /min-w-\[1840px\]/);
  assert.match(journal, /gridTemplateColumns/);
  assert.match(journal, /overflow-x-auto/);
  assert.doesNotMatch(journal, /grid-cols-1 md:grid-cols-14/);
});

test("opening balances screen supports account and analytical party balances with one reviewable journal", () => {
  assert.match(source, /\['openingBalances','الأرصدة الافتتاحية','Opening Balances'\]/);
  assert.match(source, /const renderOpeningBalances=\(\)=>\{/);
  assert.match(source, /openingAnalyticOptions\(detailAccountAnalyticType/);
  assert.match(source, /line\.partyType=analyticType;line\.partyId=String\(detail\.partyId\)/);
  assert.match(source, /action:"submitOpeningBalances"/);
  assert.match(source, /حساب موازن تلقائي/);
  assert.match(source, /if\(tab==='openingBalances'\)content=renderOpeningBalances\(\)/);
});

test("refundable third-party deposit opening balances require due dates and the due screen is monitoring-only",()=>{
  assert.match(source,/field\("تاريخ الاستحقاق"/);
  assert.match(source,/analyticType==="securityDepositParty"&&side==="debit"&&!dueDate/);
  assert.match(source,/\['dueCollections','التحصيلات والاستحقاقات','Due Collections'\]/);
  assert.match(source,/const renderDueCollections=\(\)=>/);
  assert.match(source,/dueCollectionFilter/);
  assert.match(source,/شاشة متابعة ورقابة فقط، مستقلة عن الخزينة والتحصيل والسداد/);
  assert.match(source,/لا تُنشأ سندات أو قيود من هذه الشاشة/);
  const dueScreen=source.slice(source.indexOf("const renderDueCollections=()=>"),source.indexOf(" let content=null;",source.indexOf("const renderDueCollections=()=>")));
  assert.doesNotMatch(dueScreen,/submitDueCollection|تسجيل تحصيل/);
  assert.match(apiSource,/if\(res==="dueCollections"\)/);
  assert.match(apiSource,/buildFinancialDueCollections/);
  assert.doesNotMatch(apiSource,/action==="submitDueCollection"/);
  assert.match(apiSource,/يجب تحديد تاريخ الاستحقاق لكل رصيد مدين في حساب التأمينات المستردة/);
});

test("due collections separates open, review, deleted-retry and approved completed rows",()=>{
  const dueScreen=source.slice(source.indexOf("const renderDueCollections=()=>"),source.indexOf(" let content=null;",source.indexOf("const renderDueCollections=()=>")));
  assert.match(dueScreen,/const activeItems=matched\.filter/);
  assert.match(dueScreen,/const reviewItems=matched\.filter/);
  assert.match(dueScreen,/const deletedItems=matched\.filter\(isDeleted\)/);
  assert.match(dueScreen,/const completedItems=matched\.filter/);
  assert.match(dueScreen,/panel\("الاستحقاقات المفتوحة"/);
  assert.match(dueScreen,/panel\("قيد إنهاء \/ المراجعة"/);
  assert.match(dueScreen,/panel\("قيود الإنهاء المحذوفة — إعادة الإنهاء"/);
  assert.match(dueScreen,/إعادة الإنهاء/);
  assert.match(dueScreen,/مرجع القيد المحذوف/);
  assert.match(dueScreen,/panel\("الاستحقاقات المنتهية والمعتمدة"/);
  assert.match(dueScreen,/line-through decoration-2/);
  assert.match(apiSource,/completed:isCompleted/);
  assert.match(apiSource,/deletedSettlementJournalId/);
  assert.match(apiSource,/delete_due_collection_with_review_journal/);
});

test("daily journal entry combines header, lines and attachments in one editor panel", () => {
  assert.match(source, /const journalEditorPanel=panel\('القيد اليومي'/);
  assert.match(source, /const headerSection\s*=\s*h\('section'/);
  assert.match(source, /const linesSection\s*=\s*h\('section'/);
  assert.match(source, /const attachmentsSection\s*=\s*h\('section'/);
  assert.match(source, /return h\('div',\{className:'space-y-4'\},journalEditorPanel,accountFilterPanel,draftsPanel,modal,renderReviewJournalEditor\(\),chequeNoticeModal\)/);
  const journalEditor=source.slice(source.indexOf("const linesSection ="),source.indexOf("const journalMap=",source.indexOf("const linesSection =")));
  assert.ok(journalEditor.length>0,"daily journal editor source range must be present");
  assert.doesNotMatch(journalEditor, /panel\('(بيانات رأس القيد|سطور القيد|مرفقات القيد)'/);
  assert.match(source, /'السطر '\+\(index\+1\)/);
  assert.match(source, /uploadJournalAttachments\(selectedFiles/);
});

test("daily journal add-line button appears after journal rows and before attachments", () => {
  const linesStart = source.indexOf("const linesSection =");
  const linesEnd = source.indexOf("const headerSection =", linesStart);
  const attachmentsStart = source.indexOf("const attachmentsSection =", linesEnd);
  const linesMarkup = source.slice(linesStart, linesEnd);
  const rowsPosition = linesMarkup.indexOf("...lineCards");
  const addLinePosition = linesMarkup.indexOf("addLine");
  assert.ok(linesStart >= 0 && linesEnd > linesStart, "daily journal lines section must exist");
  assert.ok(rowsPosition >= 0 && addLinePosition > rowsPosition, "Add Line must appear after the rendered journal rows");
  assert.ok(attachmentsStart > linesEnd, "attachments must remain after the journal lines section");
});

test("review journal details group header, source, lines and attachments in one collapsible panel", () => {
  const start=source.indexOf("const renderReviewJournalDetails=()=>{");
  const end=source.indexOf("const renderIntegrityFindingModal=",start);
  const details=source.slice(start,end);
  assert.match(details, /panel\(t\('بيانات القيد ومرفقاته','Journal Entry & Attachments'/);
  assert.match(details, /const headerSection=h\('section'/);
  assert.match(details, /const linesSection=h\('section'/);
  assert.match(details, /const attachmentsSection=h\('section'/);
  assert.match(details, /statementAttachmentAction\(selected\)/);
  assert.match(details, /journalAttachmentUploadControl\(selected\)/);
  assert.doesNotMatch(details, /panel\(t\('بيانات رأس القيد'/);
  assert.doesNotMatch(details, /panel\(t\('سطور القيد المحاسبي'/);
  assert.doesNotMatch(source, /selected\.type==='journal'\?h\('div',\{className:'flex flex-wrap items-center gap-3 rounded-xl border border-blue-200/);
});

test("editable review journal modal combines header, lines and attachments in one panel", () => {
  const start=source.indexOf("const renderReviewJournalEditor=()=>{");
  const end=source.indexOf("const startJournalRevision=",start);
  const editor=source.slice(start,end);
  assert.match(editor, /panel\("بيانات القيد ومرفقاته"/);
  assert.match(editor, /reviewHeaderSection/);
  assert.match(editor, /reviewLinesSection/);
  assert.match(editor, /reviewAttachmentsSection/);
  assert.match(editor, /journalAttachmentUploadControl\(draft\)/);
  assert.match(editor, /statementAttachmentAction\(draft\)/);
  assert.doesNotMatch(editor, /panel\("بيانات رأس القيد"/);
});

test("searchable financial dropdowns close when clicking outside their picker", () => {
  assert.match(source, /document\.addEventListener\('pointerdown',closeFinancePickers,true\)/);
  assert.match(source, /data-finance-picker-root':'true'/);
});

test("review journal header fits all six fields into two compact rows", () => {
  assert.match(source, /const headerField=\(label,value,onChange,type\)=>h\("label"/);
  assert.match(source, /grid grid-cols-3 gap-x-2 gap-y-1\.5 min-w-0/);
  assert.match(source, /h-8 w-full min-w-0 rounded-md border/);
  const headerStart=source.indexOf("const reviewHeaderSection=");
  const headerEnd=source.indexOf("const reviewLinesSection=",headerStart);
  const headerBlock=source.slice(headerStart,headerEnd);
  assert.ok(headerStart>=0&&headerEnd>headerStart,"unified review header section must exist");
  assert.equal((headerBlock.match(/headerField\("/g)||[]).length,6);
  assert.match(headerBlock,/headerField\("تاريخ القيد"/);
  assert.match(headerBlock,/headerField\("بيان القيد"/);
});

test("journal review editors expose and save check, invoice and document numbers in the header", () => {
  assert.match(source, /checkNumber:doc\.checkNumber\|\|""/);
  assert.match(source, /invoiceNumber:doc\.invoiceNumber\|\|""/);
  assert.match(source, /documentNumber:doc\.documentNumber\|\|""/);
  assert.match(source, /headerField\("رقم الشيك",draft\.checkNumber\|\|""/);
  assert.match(source, /headerField\("رقم الفاتورة",draft\.invoiceNumber\|\|""/);
  assert.match(source, /headerField\("رقم المستند",draft\.documentNumber\|\|""/);
  assert.match(source, /checkNumber:draft\.checkNumber\|\|""/);
  assert.match(source, /invoiceNumber:draft\.invoiceNumber\|\|""/);
  assert.match(source, /documentNumber:draft\.documentNumber\|\|""/);
  assert.match(source, /reviewDetailItem\(t\('رقم الشيك','Check Number'\),selected\.checkNumber\|\|'—'\)/);
});

test("journal attachments load in review, support multiple new files, and preserve existing files", () => {
  assert.match(source, /tab==='review'&&selected&&selected\.type==='journal'\)void loadStatementAttachments\(\[selected\]\)/);
  assert.match(source, /const appendStatementAttachment=\(entityId,rawAttachment\)=>/);
  assert.ok(source.includes("const uploadJournalAttachments=async(files,record,options)=>"));
  assert.match(source, /multiple:true,accept:'image\/\*,\.pdf,\.doc,\.docx,\.xls,\.xlsx,\.csv,\.txt'/);
  assert.match(source, /setStatementAttachmentIndex\(previous=>\{/);
  assert.match(source, /const next=current\.filter\(item=>String\(item\.id\)!==String\(attachment\.id\)\)/);
  assert.match(source, /statementAttachmentAction\(selected\)/);
  assert.match(source, /journalAttachmentUploadControl\(selected\)/);
  assert.match(source, /journalAttachmentUploadControl\(draft\)/);
  assert.match(source, /journalAttachmentUploadControl\(statementJournal\)/);
  assert.match(source, /const combined=\[\.\.\.\(found\.get\(key\)\|\|\[\]\),\.\.\.\(Array\.isArray\(previous\[key\]\)\?previous\[key\]:\[\]\)\]/);
});

test("new journal creation accepts multiple files and uploads them against the created journal ID", () => {
  assert.ok(source.includes("const [journalFiles,setJournalFiles]=React.useState([])"));
  assert.ok(source.includes("const attachmentsSection = h('section'"));
  assert.ok(source.includes("type:'file',multiple:true,accept:'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt'"));
  assert.ok(source.includes("setJournalFiles(previous=>previous.concat(accepted))"));
  assert.ok(source.includes("uploadJournalAttachments(selectedFiles,{id:result.id,type:'journal',status:result.status},{keepBusy:true,quiet:true})"));
  assert.ok(source.includes("setJournalFiles([])"));
});

test("daily journal rows show green posted and red cancelled status badges", () => {
  assert.match(source, /border-emerald-200 bg-emerald-50 text-emerald-700/);
  assert.match(source, /border-rose-200 bg-rose-50 text-rose-700/);
});

test("inventory movement screen supports edit/delete, cancelled-row cleanup and direct stock balance correction", () => {
  assert.match(source, /const openInventoryMovementEditor=movement=>/);
  assert.match(source, /action:"changeInventoryMovement"/);
  assert.match(source, /button\("تعديل",\(\)=>openInventoryMovementEditor\(item\)/);
  assert.match(source, /button\("حذف",\(\)=>void deleteInventoryMovement\(item\)/);
  assert.match(source, /busy\|\|\(inactive&&!item\.cancelledByJournalDeletion\)/);
  assert.match(source, /button\("تعديل الرصيد"/);
  assert.match(source, /button\("تصفير الرصيد"/);
});

test("balance sheet displays warehouse inventory value and compares it with account 1300", () => {
  assert.match(source, /const inventoryStatementRows=/);
  assert.match(source, /const inventorySubledgerValue=/);
  assert.match(source, /const inventoryLedgerBalance=/);
  assert.match(source, /inventoryStatementReconciliationPanel\(\)/);
});

test("inventory movement adjustment journals remain read-only in review and journal details", () => {
  assert.match(source, /!draft\.inventoryMovementChange/);
  assert.match(source, /inventoryMovementChange:doc\.inventoryMovementChange\|\|null/);
});


test("financial attachments can be deleted from invoice, statement, and partner-custody views", () => {
  assert.match(source, /const canDeleteStatementAttachment=\(attachment,assignedContext=false\)=>/);
  assert.match(source, /const deleteStatementAttachment=async\(attachment,invoiceDocumentId="",assignedContext=false\)=>/);
  assert.match(source, /action:"deleteAttachment",documentId,attachmentId:attachment\.id/);
  assert.match(source, /deleteStatementAttachment\(item,invoiceDocumentIdForAttachment\(item\)\)/);
  assert.match(source, /deleteStatementAttachment\(Object\.assign\(\{\},attachment,\{entityType:'financial',entityId:selected\.id\}\),selected\.id\)/);
  assert.match(source, /const reference=Object\.assign\(\{\},item,\{entityType:'cashCustody',entityId\}\)/);
  assert.match(source, /canDeleteStatementAttachment\(reference\)/);
  assert.match(source, /canDeleteStatementAttachment\(statementAttachmentPreview\.attachment\)/);
});


test("review journal account pickers have independent search state and a wider account field", () => {
  assert.match(source, /const select=\(label,value,onChange,options,searchKey\)=>searchablePicker/);
  assert.match(source, /const selectWithAdd=\(label,value,onChange,options,kind,defaults,searchKey\)=>select/);
  assert.match(source, /review-journal-"\+String\(draft\.id\)\+"-line-"\+index\+"-account"/);
  assert.match(source, /review-journal-"\+String\(draft\.id\)\+"-line-"\+index\+"-center"/);
  assert.match(source, /journal-modal-'\+String\(draft\.id\)\+'-line-'\+index\+'-account'/);
  assert.match(source, /journal-modal-'\+String\(draft\.id\)\+'-line-'\+index\+'-center'/);
  assert.match(source, /className:"col-span-3 min-w-0"},selectWithAdd\("كود \/ اسم الحساب"/);
  assert.match(source, /map\(\(row,i\)=>i===index\?Object\.assign\(\{\},row,\{accountCode:value/);
});


test("transferred invoice actions support edit, reassignment, deletion and personal archives on both lists", () => {
  assert.match(source, /const manageAssignment=async\(mode,source,target\)=>/);
  assert.match(source, /const saveAssignmentChanges=async\(\)=>/);
  assert.match(source, /action:"manageInvoiceAssignment",mode:"update"/);
  assert.match(source, /mode:'reassign',scope:'sent'/);
  assert.match(source, /mode,scope:source==="sent"\?"sent":"received"/);
  assert.match(source, /const receivedArchived=assignmentItems\.filter\(item=>Boolean\(item\.archivedAt\)\)/);
  assert.match(source, /const sentArchived=sentAssignmentItems\.filter\(item=>Boolean\(item\.archivedAt\)\)/);
  assert.match(source, /أرشيف المهام الواردة/);
  assert.match(source, /أرشيف التحويلات الصادرة/);
  assert.match(source, /حذف \/ إرجاع/);
  assert.match(source, /حفظ التعديلات/);
});


test("unified financial statements show final totals in their tables and keep them visible during filtering", () => {
  const tableStart = source.indexOf("const table=(headers,data,scrollStyle,options)=>{");
  const tableEnd = source.indexOf("const noticeElement=", tableStart);
  const tableRenderer = source.slice(tableStart, tableEnd);
  assert.match(tableRenderer, /data-pest-statement-summary/);
  assert.match(tableRenderer, /if\(row&&row\.props&&row\.props\['data-pest-statement-summary'\]==='true'\)return true/);

  const trialStart = source.indexOf("const trialBalanceRows=");
  const incomeStart = source.indexOf("const incomeStatementContent=()=>", trialStart);
  const trial = source.slice(trialStart, incomeStart);
  assert.match(trial, /trialBalanceGrandTotalRow/);
  assert.match(trial, /الإجمالي العام/);
  assert.match(trial, /openingDebit/);
  assert.match(trial, /periodDebit/);
  assert.match(trial, /endingDebit/);

  const incomeEnd = source.indexOf("const invoicePostingReconciliationPanel", source.indexOf("const incomeStatementContent=()=>"));
  const income = source.slice(source.indexOf("const incomeStatementContent=()=>"), incomeEnd);
  assert.match(income, /summaryRow\('صافي الدخل \(الربح \/ الخسارة\)',profit,true\)/);
  assert.match(income, /data-pest-statement-summary/);

  const balanceStart = source.indexOf("const balanceSheetContent=()=>");
  const balanceEnd = source.indexOf("const cashFlowCategoryRows=", balanceStart);
  const balance = source.slice(balanceStart, balanceEnd);
  assert.match(balance, /ملخص إجماليات قائمة المركز المالي/);
  assert.match(balance, /totalRow\('إجمالي الأصول',assets,true\)/);
  assert.match(balance, /totalRow\('إجمالي الالتزامات',liabilities,true,'credit'\)/);
  assert.match(balance, /totalRow\('إجمالي حقوق الملكية',equity,true,'credit'\)/);
  assert.match(balance, /totalRow\('إجمالي الالتزامات وحقوق الملكية'/);
  assert.match(balance, /data-pest-statement-summary/);

  const cashEnd = source.indexOf("const ledgerRows=", source.indexOf("const cashFlowCategoryRows="));
  const cash = source.slice(source.indexOf("const cashFlowCategoryRows="), cashEnd);
  assert.match(cash, /index===4\?'true'/);
  assert.match(cash, /الرصيد الختامي المتوقع/);

  const ledgerStart = source.indexOf("const ledgerRows=");
  const ledgerEnd = source.indexOf("const fullStatementsExportNode=", ledgerStart);
  const ledger = source.slice(ledgerStart, ledgerEnd);
  assert.match(ledger, /ledgerSummaryRow/);
  assert.match(ledger, /إجمالي حركة الأستاذ خلال الفترة/);
  assert.match(ledger, /ledgerRows\.concat\(\[ledgerSummaryRow\]\)/);

  assert.match(source.slice(source.indexOf("const fullStatementsExportNode="), source.indexOf("React.useEffect(()=>{", source.indexOf("const fullStatementsExportNode="))), /trialBalanceRows\.concat\(\[trialBalanceGrandTotalRow\]\)/);
});

test("financial report summary totals appear directly below report filters and duplicate diagnostics are hidden", () => {
  const filters=reportsSource.indexOf("field('من شهر'");
  const summary=reportsSource.indexOf("trialBalanceTotals");
  const exportNode=reportsSource.indexOf("fullStatementsExportNode()");
  assert.ok(filters>=0&&summary>filters&&exportNode>summary,"summary metrics must follow the period/list picker and precede the report body");
  assert.doesNotMatch(reportsSource,/criticalAccountIntegrityPanel\(\)/);
  assert.doesNotMatch(reportsSource,/controlSubledgerIntegrityPanel\(\)/);
  assert.doesNotMatch(reportsSource,/trialIntegrityNote/);
});

test("VAT input and output from all configured VAT accounts are netted into one balance-sheet asset or liability line", () => {
  assert.ok(source.includes("const financialTaxTypeForLine=line=>"));
  assert.ok(source.includes("const vatNetPosition=balanceJournals.reduce"));
  assert.ok(source.includes("const vatAccountCodes=new Set()"));
  assert.ok(source.includes("vatAccountCodes.has(String(row.account.code))"));
  assert.ok(source.includes("صافي ضريبة القيمة المضافة (مدخلات ومخرجات وسدادات)"));
  assert.ok(source.includes("const balanceAssetRows=statementRowsWithBalance(account=>account.type==='asset'&&!account.isGroup&&!vatAccountCodes.has"));
  assert.ok(source.includes("const balanceLiabilityRows=statementRowsWithBalance(account=>account.type==='liability'&&!account.isGroup&&!vatAccountCodes.has"));
});

test("financing account 2150 uses an isolated financier registry rather than suppliers, partners or users", () => {
  assert.match(source,/financingParty:"جهة التمويل \/ الدائن"/);
  assert.match(source,/else if\(type==="financingParty"\)/);
  assert.match(source,/records=registeredFinancingParties\.filter\(item=>item&&item\.active!==false\)/);
  assert.doesNotMatch(source,/label:"جهة ممولة:|label:"شريك:|label:"مستخدم \/ ممول:/);
  assert.match(source,/openQuickAdd\("financingParties",onChange,\{name:extractFinancingPartyName\(description\)\}\)/);
  assert.match(source,/financingParty:'جهة تمويل \/ دائن'/);
  assert.match(source,/\['partnerCurrentAccount','financingParty'\]\.includes\(account\.subledgerType\)/);
});

test("smart closing page exposes a precision accounting audit with actionable findings", () => {
  assert.match(source,/const runIntegrityAudit=async\(\)=>/);
  assert.match(source,/Math\.abs\(Math\.round\(difference\*100\)\)>0/);
  assert.match(source,/Math\.abs\(Math\.round\(debitDiff\*100\)\)>0/);
  assert.match(source,/مطابقة الأستاذ العام مع الأستاذ المساعد/);
  assert.match(source,/مطابقة مبلغ السداد الضريبي/);
  assert.match(source,/اختلاف طرف ضريبة الخصم/);
  assert.match(source,/button\(integrityAuditBusy\?'جارٍ الفحص\.\.\.'\s*:\s*'تشغيل فحص سلامة القيود',runUnifiedReview/);
  assert.match(source,/نتائج فحص سلامة القيود والترحيل/);
  assert.match(source,/توجيه الضريبة/);
  assert.match(source,/جهة التمويل/);
});

test("smart closing screen visibly lists the accounting audit rule catalog", () => {
  assert.match(source,/نطاق الفحص/);
  assert.match(source,/سلامة القيد والتوازن/);
  assert.match(source,/جهات التمويل/);
  assert.match(source,/توجيه الضرائب/);
  assert.match(source,/مطابقة الأستاذ المساعد/);
  assert.match(source,/دفتر الأستاذ وميزان المراجعة/);
});

test("financing journal audit compares the lender named in the description with the selected financier", () => {
  assert.match(source,/const statedFinancierName=extractFinancingPartyName/);
  assert.match(source,/جهة تمويل غير مسجلة/);
  assert.match(source,/اختلاف الممول مع البيان/);
  assert.match(source,/expectedPartyId/);
});

test("manual withholding tax lines are checked against their matching supplier or customer control account", () => {
  assert.match(source,/const counterpartAccountCode=withholdingPartyType==="vendor"\?"281":withholdingPartyType==="customer"\?"1210":""/);
  assert.match(source,/اختلاف طرف ضريبة الخصم/);
  assert.match(source,/غياب فهرس دفتر الأستاذ/);
});

test("financier auto-matching extracts explicit lender names without inventing names from generic descriptions", () => {
  const start=source.indexOf("const extractFinancingPartyName=value=>");
  const end=source.indexOf("const analyticPickerWithAdd=",start);
  const extractor=source.slice(start,end);
  assert.ok(start>=0&&end>start,"financier name parser must be present");
  assert.match(extractor,/الممول/);
  assert.match(extractor,/تمويل/);
  assert.match(extractor,/قرض/);
  assert.match(extractor,/return ""/);
  assert.doesNotMatch(extractor,/match&&match/);
});

test("VAT movement and settlement detail is displayed inside statements but excluded from profit", () => {
  assert.match(source,/tax_payment:"سداد ضريبة/);
  assert.match(source,/vat_refund:"استرداد قيمة مضافة/);
  assert.match(source,/موقف الضرائب — إيضاح مستقل داخل قائمة الدخل/);
  assert.match(source,/incomeTaxLines=periodJournals\.flatMap/);
  assert.match(source,/incomeVatClosing/);
  assert.match(source,/لا تُضاف إلى الإيرادات أو المصروفات ولا تغيّر صافي الربح/);
});

test("all searchable account pickers support inline coding and canceling search preserves the current value", () => {
  assert.match(source,/needle=normalizeMatch\(query\),addItem=list\.find\(item=>String\(item\.value\)==='__quick_add__'\)/);
  assert.match(source,/query=opened\?\(hasQuery\?String\(journalPickerSearch\[searchKey\]\|\|''\):''\):String\(selected&&selected\.label\|\|''\)/);
  assert.doesNotMatch(source,/else if\(value\)onChange\(\{\}\)/);
  assert.match(source,/selectWithAdd\('الحساب المحاسبي',accountAnalysisCode/);
  assert.match(source,/selectWithAdd\(["']الحساب المقابل["'],offset/);
  assert.match(source,/selectWithAdd\('الحساب المحاسبي المرتبط',quickAddForm\.accountCode/);
  assert.match(source,/selectWithAdd\('الحساب الأب',masterForm\.parentCode/);
  assert.match(source,/selectWithAdd\('الحساب الأب',quickAddForm\.parentCode/);
});

test("current-screen export toolbar scrolls normally and does not stick to the viewport", () => {
  assert.match(indexHtml,/\.app-report-toolbar\{position:static!important;top:auto!important;/);
  assert.match(indexHtml,/box-shadow:none!important/);
});


test("account 2150 remains an analytical financing control account in journals while account statements stay chart-only", () => {
  assert.match(source, /const accounts=rows\(master\.chartOfAccounts\)\.map\(account=>String\(account\.code\)==="2150"/);
  assert.match(source, /subledgerType:"financingParty",isControl:true/);
  const accountMapping=source.slice(source.indexOf('const accounts=rows(master.chartOfAccounts)'),source.indexOf('const centers=',source.indexOf('const accounts=rows(master.chartOfAccounts)')));
  assert.doesNotMatch(accountMapping,/isGroup:false/);
  assert.match(source, /const missingAnalytic=\(journal\.lines\|\|\[\]\)\.map/);
  assert.match(source, /account\.subledgerType&&!String\(item\.line\.partyId\|\|""\)\.trim\(\)/);
  assert.match(source, /else if\(type==="financingParty"\)\{\s*records=registeredFinancingParties\.filter/);
  assert.match(source, /if\(type==="financingParty"\)return searchablePicker/);
  const statement=source.slice(source.indexOf("const renderPartyStatements = function() {"),source.indexOf("const renderPartnerCurrent=()=>{"));
  assert.match(statement, /select\("نوع كشف الحساب",selectedCode/);
  assert.doesNotMatch(statement, /partyStatement\.type==="financingParty"/);
});

test("analytical party selectors support quick creation of customers and financing parties", () => {
  assert.match(source, /const analyticPickerWithAdd=/);
  assert.match(source, /openQuickAdd\("parties",onChange,\{partyType:partyKind\}\)/);
  assert.match(source, /analyticPickerWithAdd\('الطرف التحليلي — '\+analyticPartyLabel\(analyticType\)/);
  assert.match(source, /analyticPickerWithAdd\("الطرف التحليلي",detailAccountAnalyticType/);
  assert.match(source, /else if\(type==="bankAccount"\)\{\s*records=rows\(master\.bankAccounts\)\.filter\(item=>item&&item\.active!==false\)\.map/);
  assert.match(source, /String\(item\.currency\|\|"EGP"\)\.toUpperCase\(\)/);
  assert.match(source, /partyId:"BDE-EGP"/);
  assert.match(source, /value:"BDE-USD",label:"BDE-USD — بنك تنمية الصادرات المصري — دولار أمريكي \(USD\)"/);
  assert.match(source, /const journalAnalyticPartyOptions=\(type,accountCode,currentPartyId\)=>/);
  assert.doesNotMatch(source, /options\.filter\(option=>!option\.value\|\|String\(option\.value\)==="BDE-EGP"/);
  assert.match(source, /openingAnalyticOptions[\s\S]*?existingBankCodes\.has\("BDE-USD"\)/);
  assert.match(source, /const bankAnalyticOptionsFor=type=>[\s\S]*?known\.has\("BDE-USD"\)/);
  assert.match(source, /editable&&analyticType\?analyticPickerWithAdd\(/);
});

test("opening or closing an analytical picker does not replace its existing value without a selection", () => {
  const picker=source.slice(source.indexOf("const searchablePicker="), source.indexOf("const searchablePickerWithAdd="));
  assert.match(picker, /const choose=item=>\{\s*onChange\(item\.value\)/);
  assert.match(picker, /onFocus:e=>\{const target=e\.currentTarget\|\|e\.target;setJournalPickerAnchor/);
  assert.match(picker, /setJournalPickerSearch\(old=>Object\.assign\(\{\},old,\{\[searchKey\]:''\}\)\)/);
  assert.match(picker, /if\(e\.key==='Escape'\)setJournalPickerOpen/);
});

test("employee advance and custody analytic selectors use coded master registries, not the user directory", () => {
  const options = source.slice(source.indexOf("const analyticPartyOptions="), source.indexOf("const openJournalModal="));
  assert.match(options, /registry=type==="employeeCustody"\?rows\(master\.employeeCustodies\):rows\(master\.employeeAdvances\)/);
  assert.doesNotMatch(options, /activeAnalyticUsers\.map\(user/);
  assert.match(source, /openQuickAdd\(kind,\(code,record\)=>\{if\(record\)onChange\(String\(record\.employeeUid\|\|record\.code\|\|code\|\|""\)\);\},\{\}\)/);
  assert.match(source, /value:"__quick_add__",label:"＋ إضافة كود "\+labelText\+" جديد"/);
  assert.match(source, /employeeUid:f\.employeeUid\|\|""/);
  assert.match(apiSource, /const masterCodeId=\(value,kind\)=>\{const raw=txt\(value,120\);/);
  assert.match(apiSource, /code=masterCodeId\(item\.code,kind\)/);
  assert.match(apiSource, /code=masterCodeId\(row\.code,kind\)/);
  assert.match(source, /أدخل كودًا صالحًا للسلفة أو العهدة/);
});

test("employee advance and custody codes are maintained in the central master directory", () => {
  assert.match(source, /employeeAdvances:"masters",employeeCustodies:"masters"/);
  assert.match(source, /\["employeeAdvances","أكواد السلف"\],\["employeeCustodies","أكواد العهد"\]/);
  assert.match(source, /employeeAdvances:\{label:'أكواد السلف',kind:'employeeAdvances',columns:\['code','name','employeeUid'\]\}/);
  assert.match(source, /employeeCustodies:\{label:'أكواد العهد',kind:'employeeCustodies',columns:\['code','name','employeeUid'\]\}/);
  assert.match(source, /const canViewMasterDirectory=/);
  assert.doesNotMatch(source, /\['accounts','دليل الحسابات','Chart of Accounts'\]/);
  assert.doesNotMatch(source, /\['centers','مراكز التكلفة','Cost Centers'\]/);
});

test("employee advance and custody registries are server-validated and protected by their historical ledger references", () => {
  assert.match(apiSource, /employeeAdvances:"masters",employeeCustodies:"masters"/);
  assert.match(apiSource, /const employeeUid=String\(item\.employeeUid\|\|""\)\.trim\(\)/);
  assert.match(apiSource, /يوجد كود نشط لهذا الموظف بالفعل/);
  assert.match(apiSource, /kind==="employeeAdvances"\|\|kind==="employeeCustodies"/);
  assert.ok(apiSource.includes('adminRead("partyLedger/"+subledgerType+"/"+id(analyticPartyId))'));
  assert.match(apiSource, /findMasterReferences\(ctx,kind,code\)/);
  assert.match(source, /employeeUid:\['employeeuid'/);
});

test("global table filters publish full account and cost center lookup options for the shared grid", () => {
  assert.match(source, /window\.PEST_FINANCE_FILTER_LOOKUPS=lookups/);
  assert.match(source, /Keep the latest lightweight master lookups available/);
  assert.doesNotMatch(source, /if\(window\.PEST_FINANCE_FILTER_LOOKUPS===lookups\)delete/);
  assert.match(source, /accounts:accounts\.filter\(account=>account&&account\.code\)/);
  assert.match(source, /costCenters:centers\.filter\(center=>center&&\(center\.code\|\|center\.id\)\)/);
});

test("journal comprehensive search is scoped to account, cost center or analytical details without removing date filtering", () => {
  assert.match(source, /screenTableSearchScope/);
  assert.match(source, /pest:journal-search-scope/);
  assert.match(source, /const journalSearchScope=options&&options\.journalLineFilters\?screenTableSearchScope:''/);
  assert.match(source, /journalRecordFieldSearchText\(x,'accounts'\)/);
  assert.match(source, /journalRecordFieldSearchText\(x,'costCenters'\)/);
  assert.match(source, /journalRecordFieldSearchText\(x,'analytics'\)/);
  for(const kind of ["invoiceNumber","checkNumber","documentNumber","journalNumber"])assert.match(source,new RegExp("journalRecordFieldSearchText\\(x,'"+kind+"'\\)"));
  assert.match(source, /data-pest-search-accounts/);
  assert.match(source, /data-pest-search-cost-centers/);
  assert.match(source, /data-pest-search-analytics/);
  assert.match(source, /data-pest-search-invoice-number/);
  assert.match(source, /data-pest-search-check-number/);
  assert.match(source, /data-pest-search-document-number/);
  assert.match(source, /data-pest-search-journal-number/);
  assert.match(source, /journalLineFilters:true/);
  assert.match(source, /data-pest-grid-journal-filters/);
  assert.match(source, /tableDateForRow\(row,dateColumnIndex\)/);
});

test("unified master directory retains cost center analysis and the same master records feed inline dropdown creation", () => {
  const masterView = source.slice(source.indexOf("const renderMasters="), source.indexOf("const renderTax="));
  assert.match(masterView, /activeMasterViewKind==="costCenters"\?renderCostCenterAnalysis\(\):null/);
  assert.match(source, /financeAreaForMaster\(kind\)/);
  assert.match(source, /const visibleNav=masterDirectoryOnly\?\[\]:nav\.filter\(item=>item\[0\]!==\"masters\"/);
  assert.match(apiSource, /for\(const k of \[[\s\S]*"employeeAdvances","employeeCustodies","settings"\]\)out\[k\]=\(await adminRead\(k\)\)\|\|\{\};/);
});

test("employee advance and custody codes can be saved and imported without linking a user", () => {
  const save = apiSource.slice(apiSource.indexOf('if(action==="saveMaster")'), apiSource.indexOf('if(action==="deleteMasters")'));
  const imported = apiSource.slice(apiSource.indexOf('if(action==="importMasters")'), apiSource.indexOf('if(action==="submitProjectEvent")'));
  assert.match(save, /const employeeUid=String\(item\.employeeUid\|\|""\)\.trim\(\)/);
  assert.match(save, /if\(employeeUid\)\{/);
  assert.match(save, /delete item\.employeeUid/);
  assert.doesNotMatch(save, /يجب ربط كود السلفة أو العهدة/);
  assert.match(imported, /const employeeUid=String\(row\.employeeUid\|\|""\)\.trim\(\)/);
  assert.match(imported, /if\(employeeUid\)\{/);
  assert.match(source, /اسم المستخدم المرتبط \(اختياري\)/);
  assert.match(source, /' — @'\+user\.username/);
  assert.match(source, /بدون ربط بمستخدم/);
  assert.match(source, /item\.employeeUid\|\|item\.code/);
});

test("employee custody and advance codes remain analytical choices in journals without separate statement types", () => {
  assert.match(source, /if\(type==="employeeCustody"\|\|type==="employeeAdvance"\)\{/);
  assert.match(source, /type==="employeeCustody"\?rows\(master\.employeeCustodies\):rows\(master\.employeeAdvances\)/);
  assert.match(source, /const analyticPickerWithAdd=\(label,type,value,onChange,options,searchKey,description\)=>/);
  assert.match(source, /type==="employeeAdvance"\?"employeeAdvances":"employeeCustodies"/);
  const statement = source.slice(source.indexOf("const renderPartyStatements = function()"), source.indexOf("const renderPartnerCurrent"));
  assert.match(statement, /select\("نوع كشف الحساب",selectedCode/);
  assert.doesNotMatch(statement, /employeeRegistry|employeeType|partyStatement\.type==="employeeAdvance"/);
});

test("main searchable dropdown uses a body portal and viewport-aware fixed placement", () => {
  const picker = indexHtml.slice(indexHtml.indexOf("function PestSearchableSelect(props){"), indexHtml.indexOf("function App(){"));
  assert.match(picker, /ReactDOM\.createPortal\(menu,document\.body\)/);
  assert.match(picker, /position:'fixed'/);
  assert.match(picker, /spaceBelow/);
  assert.match(picker, /spaceAbove/);
  assert.match(picker, /window\.addEventListener\('scroll',reposition,true\)/);
  assert.match(picker, /viewport\.addEventListener\('resize',reposition\)/);
  assert.match(indexHtml, /\.app-workspace select\{-webkit-appearance:none!important/);
  assert.match(indexHtml, /PEST_CRM_MODULE_BUILD='20261124-crm-dropdown-portal-v2'/);
  assert.match(indexHtml, /pest-crm-module\.js\?v='\+PEST_CRM_MODULE_BUILD/);
});

test("CRM searchable dropdown uses a body portal and repositions instead of being clipped by nested panels", () => {
  const picker = crmSource.slice(crmSource.indexOf("function CrmSearchableSelect(props){"), crmSource.indexOf("const select = (label,value,onChange,options,opts)"));
  assert.match(picker, /ReactDOM\.createPortal\(menu,document\.body\)/);
  assert.match(picker, /position:'fixed'/);
  assert.match(picker, /spaceBelow/);
  assert.match(picker, /spaceAbove/);
  assert.match(picker, /window\.addEventListener\('scroll',reposition,true\)/);
  assert.match(picker, /data-crm-picker-menu/);
});

test("master directory flag is initialized before its first effect dependency array is evaluated", () => {
  const flag = source.indexOf("const masterDirectoryOnly=props.masterDirectoryOnly===true;");
  const effect = source.indexOf("React.useEffect(()=>{if(masterDirectoryOnly)");
  assert.ok(flag >= 0, "master directory flag must be initialized");
  assert.ok(effect >= 0, "master directory effect must be present");
  assert.ok(flag < effect, "masterDirectoryOnly must be declared before useEffect evaluates its dependency array");
});

test("master directory permissions allow master-data users to load and maintain all master code types", () => {
  assert.match(apiSource, /if\(!hasPermission\(profile,"financial","view"\)&&!hasPermission\(profile,"master","view"\)&&!hasPermission\(profile,"financial_masters","view"\)\)requirePermission\(profile,"financial","view"\)/);
  assert.match(apiSource, /const requireFinanceMaster=\(kind,action\)=>\{\s*if\(\["parties","financingParties","securityDepositParties","employeeAdvances","employeeCustodies"\]\.includes\(kind\)&&hasPermission\(profile,"master",action\)\)return true;/);
  assert.match(apiSource, /requireFinanceMaster\(kind,previous\?"edit":"add"\)/);
  assert.match(indexHtml, /tabId==='master'\?\(hasPermission\('master','view'\)\|\|hasPermission\('financial_masters','view'\)\)/);
});

test("master code list appears directly under the type selector before the import section", () => {
  const masterView = source.slice(source.indexOf("const renderMasters="), source.indexOf("const renderTax="));
  assert.match(masterView, /select\("نوع البيانات",activeMasterViewKind/);
  const rendered = masterView.slice(masterView.indexOf('return h("div",{className:"space-y-3"}'));
  assert.ok(rendered.indexOf('panel("دليل الأكواد والبيانات الأساسية"') < rendered.indexOf("listPanel,"));
  assert.ok(rendered.indexOf("listPanel,") < rendered.indexOf("importPanel,"));
  assert.doesNotMatch(masterView, /panel\("أنواع البيانات الأساسية"/);
});

test("the global master navigation opens the unified directory instead of the legacy customer/vendor page", () => {
  assert.match(indexHtml, /master:'دليل الأكواد والبيانات الأساسية'/);
  assert.match(indexHtml, /id:'master',label:rtl\?'دليل الأكواد والبيانات الأساسية':'Master Codes & Master Data',icon:'fa-database',tab:'master'/);
  assert.doesNotMatch(indexHtml, /id:'masterGroup'/);
  assert.match(indexHtml, /masterDirectoryOnly=\{tab==='master'\}/);
  assert.match(indexHtml, /can=\{\(module,action\)=>\{if\(tab==='master'&&module==='financial_masters'\)/);
  assert.match(indexHtml, /externalPartyRequest=\{financialPartyMasterRequest\}/);
  assert.match(indexHtml, /tab==='master'&&financialPartyReturn&&/);
  assert.match(indexHtml, /function openFinancialPartyMaster\(payload\)[\s\S]*setFinancialPartyMasterRequest/);
});

test("financial dropdowns open on the side with more visible space and keep the previous choice visible while searching", () => {
  const picker = source.slice(source.indexOf("const searchablePicker="), source.indexOf("const searchablePickerWithAdd="));
  assert.match(picker, /position:'fixed',zIndex:10000/);
  assert.match(source, /spaceBelow=Math\.max\(0,vh-rect\.bottom-8\)/);
  assert.match(source, /spaceAbove=Math\.max\(0,rect\.top-8\)/);
  assert.match(source, /openBelow=spaceBelow>=spaceAbove/);
  assert.match(picker, /ReactDOM\.createPortal\(menu,document\.body\)/);
  assert.match(picker, /data-finance-picker-menu/);
  assert.match(source, /window\.addEventListener\('scroll',reposition,true\)/);
  assert.match(source, /if\(openBelow\)anchor\.top=/);
  assert.match(source, /else anchor\.bottom=/);
  assert.match(picker, /const selectedCurrent=selected&&String\(selected\.value\)!==''\?selected:null/);
  assert.match(picker, /filteredMatches\.filter\(item=>!selectedCurrent\|\|String\(item\.value\)!==String\(selectedCurrent\.value\)\)/);
  assert.match(picker, /'الاختيار الحالي'/);
});

test("current screen report toolbar stays in normal document flow", () => {
  assert.match(indexHtml, /\.app-report-toolbar\{position:static!important;top:auto!important;inset:auto!important;z-index:auto!important;transform:none!important;/);
});


test("financing-party analytics are resolved from the 2150 account and journal description, never borrowed from suppliers", () => {
  const openModal = source.slice(source.indexOf("const openJournalModal=doc=>{"), source.indexOf("const updateJournalModalLine="));
  const partyLabel = source.slice(source.indexOf("const reviewPartyLabel="), source.indexOf("const renderReviewJournalDetails="));
  assert.match(source, /String\(account\.code\)==="2150"[\s\S]*subledgerType:"financingParty"/);
  assert.match(openModal, /const analyticType=analyticTypeForAccount\(account,line\)/);
  assert.match(openModal, /matchFinancingPartyFromText\(\[line\.description,doc\.description,doc\.reference\]\.join\(" "\)\)\|\|saved/);
  assert.match(openModal, /partyType:"financingParty",partyId:matched\?String\(matched\.code\|\|matched\.id\):""/);
  assert.match(partyLabel, /registeredFinancingParties\.find/);
  assert.match(source, /openQuickAdd\("financingParties",onChange,\{name:extractFinancingPartyName\(description\)\}\)/);
});

test("Smart closing audit checks cents, analytical control balances, account mappings and withholding party codes", () => {
  const audit = source.slice(source.indexOf("const runIntegrityAudit=async()=>{"), source.indexOf("const openReviewItem=async"));
  assert.match(audit, /api\(periodQuery\)\.catch\(\(\)=>null\)/);
  assert.match(audit, /auditBalanceFlat=flattenJournals\(auditBalanceJournals\)/);
  assert.match(audit, /مطابقة الأستاذ العام مع الأستاذ المساعد/);
  assert.match(audit, /تصنيف الحساب الرئيسي/);
  assert.match(audit, /اختلاف طرف ضريبة الخصم/);
  assert.match(audit, /مطابقة قيمة ضريبة الفاتورة/);
  assert.match(audit, /مطابقة مبلغ السداد الضريبي/);
  assert.match(audit, /Math\.round\(difference\*100\)/);
  assert.match(source, /renderIntegrityAuditPanel\(\)/);
  assert.match(source, /button\(integrityAuditBusy\?'جارٍ الفحص\.\.\.'\s*:\s*'تشغيل فحص سلامة القيود',runUnifiedReview/);
});

test("withholding invoice journal lines inherit the same supplier/customer analytical code as their source invoice", () => {
  assert.match(apiSource, /const taxOverride=invoiceJournalOverrideRow\(inv,"otherTax:"\+index\),taxAccountCode=String\(taxOverride&&taxOverride\.accountCode\|\|tax\.accountCode\|\|""\)/);
  assert.match(apiSource, /Object\.assign\(\{accountCode:tax\.accountCode,debit:amount,credit:0,[\s\S]*taxParty\)/);
  assert.match(apiSource, /Object\.assign\(\{accountCode:tax\.accountCode,debit:0,credit:amount,[\s\S]*taxParty\)/);
});

test("income statement tax disclosure uses configured tax types and links to the unified tax report", () => {
  assert.ok(source.includes('const incomeTaxMetric=(label,value,target)=>h("button"'));
  assert.ok(source.includes("incomeTaxLines=periodJournals.flatMap"));
  assert.ok(source.includes("financialTaxTypeForLine(line)"));
  assert.ok(source.includes('incomeTaxMetric("ضريبة مدخلات المشتريات — جميع الأكواد"'));
  assert.ok(source.includes('incomeTaxMetric("ضريبة مخرجات المبيعات — جميع الأكواد"'));
  assert.ok(source.includes('incomeTaxMetric("ضريبة الخصم — مدين لصالح الشركة"'));
  assert.ok(source.includes('incomeTaxMetric("ضريبة الإضافة — دائن مستحقة"'));
  assert.ok(source.includes('target==="tax"?setTab("tax")'));
  assert.ok(source.includes("اضغط رقم القيد في الجدول لعرض مستند السداد أو الفاتورة والقيد بالكامل"));
});


test("reviewed sales and purchase invoices expose an open attachment action through the shared viewer", () => {
  const reviewStart=source.indexOf("const renderReview=()=>panel(");
  const reviewEnd=source.indexOf("const renderCash=()=>",reviewStart);
  const review=source.slice(reviewStart,reviewEnd);
  const attachmentStart=review.indexOf("(selected.type==='invoice'||selected.type==='cash')");
  const attachmentEnd=review.indexOf("selected.type==='bankLine'?",attachmentStart);
  const attachmentPanel=review.slice(attachmentStart,attachmentEnd);
  assert.ok(attachmentStart>=0&&attachmentEnd>attachmentStart,"invoice review attachment panel must exist");
  assert.match(attachmentPanel,/button\('فتح المرفق',function\(\)\{void openStatementAttachmentFile\(Object\.assign\(\{\},attachment,\{entityType:'financial',entityId:selected\.id\}\)\);\},'primary',busy\)/);
  assert.match(attachmentPanel,/button\('تحميل المرفق'/);
  assert.match(attachmentPanel,/button\('حذف'/);
  assert.match(source,/if\(typeof props\.onOpenAttachment==="function"\)/);
});

test("review queue shows journal amount and decision-supporting information", () => {
  assert.match(source, /table\(\['رقم المستند \/ القيد','البيان والمرجع','النوع','التاريخ','الطرف','المشروع','المبلغ','مقدم الطلب','الحالة','ملاحظات الفحص','المرفق','مراجعة'\]/);
  assert.match(source, /amount=Number\(x\.total\|\|x\.amount\|\|0\)/);
  assert.match(source, /fmt\(amount\)\+' '\+currency/);
  assert.match(source, /x\.description\|\|title/);
  assert.match(source, /'أخطاء: '\+errors\.length/);
  assert.match(source, /'تنبيهات: '\+warnings\.length/);
});

test("review approval and smart closing tools use separate workspaces", () => {
  assert.match(source, /const renderReview=\(\)=>panel\('مركز المراجعة والاعتماد'/);
  assert.match(source, /const renderSmartClosingReview=\(\)=>panel\('الإقفال والمراجعة الذكية'/);
  assert.match(source, /\['review','المراجعة والاعتماد','Review & Approval'\]/);
  assert.match(source, /\['smartClosingReview','الإقفال والمراجعة الذكية','Smart Closing & Review'\]/);
  const reviewStart = source.indexOf("const renderReview=()=>");
  const reviewEnd = source.indexOf("const renderCash=", reviewStart);
  const approvalScreen = source.slice(reviewStart, reviewEnd);
  assert.doesNotMatch(approvalScreen, /renderAccountReview\(\)|renderIntegrityAuditPanel\(\)|runUnifiedReview|نطاق الفحص/);
  const smartStart = source.indexOf("const renderSmartClosingReview=()=>");
  const smartEnd = source.indexOf("const renderQuickAdd = function()", smartStart);
  const smartScreen = source.slice(smartStart, smartEnd);
  assert.match(smartScreen, /renderIntegrityAuditPanel\(\)/);
  assert.match(smartScreen, /renderAccountReview\(\)/);
  assert.match(source, /if\(tab==='smartClosingReview'\)content=renderSmartClosingReview\(\)/);
  for (const heading of ["تحليل الحسابات والأطراف ومطابقة الأرصدة","فروق التقريب في الحسابات المؤهلة","الأرصدة الصغيرة للموردين والعملاء","فاحص المراجع الذكي","قائمة الحسابات وحالة الإقفال"]) {
    assert.equal(source.split(heading).length - 1, 1, "section should appear only once: " + heading);
  }
});

test("audit findings present current state, recommendations and user-controlled decisions", () => {
  assert.match(source, /const renderIntegrityFindingModal=\(\)=>/);
  assert.match(source, /الوضع القائم \/ سبب المشكلة/);
  assert.match(source, /المعالجة المقترحة/);
  assert.match(source, /الإبقاء كما هو وتوثيق القرار/);
  assert.match(source, /قبول الاقتراح وفتح المعالجة/);
  assert.match(source, /تعديل يدوي دون تطبيق الاقتراح/);
  assert.match(source, /إلغاء دون تغيير/);
  assert.match(source, /createJournalRevision/);
});

test("financial entry line fields stay on one horizontal row with local scrolling across screens",()=>{
  assert.match(source,/grid grid-cols-12 gap-2 min-w-\[1450px\] rounded-xl border bg-slate-50 p-3 pest-finance-line-row/);
  assert.match(source,/overflow-x-auto pb-1 pest-finance-line-scroll/);
  assert.match(source,/gridTemplateColumns:'repeat\(14,minmax\(0,1fr\)\)'/);
  assert.match(source,/grid gap-2 min-w-\[1540px\] rounded-lg border bg-slate-50 p-2 pest-finance-line-row/);
  assert.match(source,/grid gap-2 min-w-\[1540px\] p-3 border bg-slate-50 rounded-xl pest-finance-line-row/);
  assert.match(source,/grid grid-cols-12 min-w-\[1280px\] gap-2 items-end/);
  assert.match(source,/min-w-\[1840px\] items-end/);
  assert.match(source,/space-y-3 overflow-x-auto pb-1 pest-finance-line-scroll/);
});

test("review journal editor supports inline coding for analytical parties above the editor", () => {
  assert.match(source, /analyticPickerWithAdd\("الطرف التحليلي/);
  assert.match(source, /z-\[240\]/);
  assert.match(source, /w-full min-h-11 flex items-center justify-between/);
});


test("all financial report tables use independent bounded vertical and horizontal scrolling", () => {
  assert.match(source, /const table=\(headers,data,scrollStyle,options\)=>/);
  assert.match(source, /maxHeight:'min\(62vh, 620px\)'/);
  assert.match(source, /overflowY:'auto'/);
  assert.match(source, /overflowX:'auto'/);
  assert.match(source, /overscrollBehavior:'contain'/);
  assert.match(source, /scrollbarGutter:'stable'/);
  assert.match(source, /role:'region','aria-label':'جدول '\+exportTitle/);
  assert.match(source, /sticky top-0 z-10 bg-slate-50 '\+\(options&&options\.compact\?'px-2 py-2 text-xs':'p-3'\)\+' whitespace-nowrap text-right align-middle font-extrabold text-slate-600/);
  assert.match(source, /Object\.assign\(\{[\s\S]*\},scrollStyle\|\|\{\}\)/);
});

test("imported journals needing completion use the shared scrollable report table", () => {
  const start=source.indexOf("const renderLegacyImport=()=>{");
  const end=source.indexOf("const renderMasters",start);
  const archive=source.slice(start,end);
  assert.ok(start>=0&&end>start,"legacy import screen must exist");
  assert.match(archive, /panel\("القيود المستوردة التي تحتاج استكمالًا"/);
  assert.match(archive, /corrections\.length\?table\(/);
  assert.match(archive, /correctionRows/);
});

test("legacy imported journal completion list loads documents when its tab opens and avoids false zero counts", () => {
  assert.match(source, /const loadLegacyImportDocuments=async\(\)=>\{/);
  assert.match(source, /api\('\?resource=documents'\)/);
  assert.match(source, /if\(tab!=='legacyImport'\|\|!currentUser\|\|currentUser\.role!=='admin'\)return/);
  assert.match(source, /void loadLegacyImportDocuments\(\)/);
  const start=source.indexOf("const renderLegacyImport=()=>{");
  const end=source.indexOf("const renderMasters",start);
  const archive=source.slice(start,end);
  assert.match(archive, /loadLegacyImportDocuments/);
  assert.match(archive, /legacyImportDocumentsLoaded\?imported\.length:"جارٍ التحميل\.\.\."/);
  assert.match(archive, /legacyImportDocumentsLoading\?"جارٍ تحميل القيود المستوردة\.\.\."/);
});

test("financial searchable dropdown safely handles missing or detached inputs during journal editing", () => {
  assert.match(source, /const financePickerFallbackPosition=\(\)=>\(/);
  assert.match(source, /if\(!element\|\|typeof element\.getBoundingClientRect!=='function'\|\|element\.isConnected===false\)return financePickerFallbackPosition\(\)/);
  assert.match(source, /if\(input&&input\.isConnected!==false&&typeof input\.getBoundingClientRect==='function'\)positions\[key\]=financePickerPosition\(input\)/);
  assert.match(source, /const target=e\.currentTarget\|\|e\.target;setJournalPickerAnchor/);
});


test("finance writes distinguish successful save/approval from a later screen-refresh failure", () => {
  assert.ok(source.includes("cache:'no-store'"));
  assert.ok(source.includes("تعذر الاتصال بخادم الحسابات"));
  assert.ok(source.includes("silent=Boolean(options&&options.silent)"));
  assert.ok(source.includes("تم حفظ التعديلات على الخادم، لكن تعذر تحديث بعض بيانات الشاشة"));
  assert.ok(source.includes("تم تنفيذ القرار وحفظه على الخادم، لكن تعذر تحديث بعض بيانات الشاشة"));
  assert.ok(source.includes("لا تكرر الاعتماد"));
  assert.ok(source.includes("const expectedStatus=decision==="));
});


test("legacy journal archive import accepts Excel workbooks and provides a structured workbook template", () => {
  assert.match(source, /const legacyExcelBuildPackage=\(workbook,fileName\)=>\{/);
  assert.match(source, /const downloadLegacyImportTemplate=\(\)=>\{/);
  assert.match(source, /legacyExcelBuildPackage\(workbook,file\.name\)/);
  assert.match(source, /accept:"\.xlsx,\.xls,\.json/);
  assert.match(source, /تنزيل نموذج Excel/);
  assert.match(source, /ورقة القيود/);
  assert.match(source, /دليل الحسابات/);
  assert.match(source, /sourceTotals:\{debit,credit,difference\}/);
  assert.match(source, /forceNeedsCorrection:group\.needsCorrectionReasons\.length>0/);
  assert.match(source, /batchId:importBatchId,journals:batch/);
  assert.match(source, /extension==="json"/);
  assert.match(source, /if\(group\.lines\.length>450\)/);
  const archiveStart=source.indexOf("const renderLegacyImport=()=>{");
  const archiveEnd=source.indexOf("const renderMasters",archiveStart);
  assert.ok(archiveStart>=0&&archiveEnd>archiveStart);
  assert.match(source.slice(archiveStart,archiveEnd), /ملف Excel يحتوي على ورقة القيود/);
  assert.match(source, /window\.PEST_FINANCE_MODULE_VERSION="20261231-cheque-result-hover-tip-v4"/);
  assert.match(indexHtml, /20261231-cheque-result-hover-tip-v4/);
});

test("legacy archive corrections and review journal details expose a permission-gated delete button", () => {
  const archiveStart=source.indexOf("const renderLegacyImport=()=>{");
  const archiveEnd=source.indexOf("const renderMasters",archiveStart);
  const archive=source.slice(archiveStart,archiveEnd);
  assert.ok(archiveStart>=0&&archiveEnd>archiveStart,"legacy import screen must exist");
  assert.match(archive, /canFinance\("journal","delete"\)\?button\("مسح القيد",\(\)=>void deleteJournalDocument\(item\),"danger",busy\)/);
  const reviewStart=source.indexOf("const renderReview=()=>panel(");
  const reviewEnd=source.indexOf("const renderCash=()=>",reviewStart);
  const review=source.slice(reviewStart,reviewEnd);
  assert.ok(reviewStart>=0&&reviewEnd>reviewStart,"review screen must exist");
  assert.match(review, /selected\.type==='journal'&&canFinance\("journal","delete"\)\?button\('مسح القيد',\(\)=>void deleteJournalDocument\(selected\),'danger',busy\)/);
  assert.match(source, /سيتم مسح القيد المستورد من أرشيف القيود وقائمة المراجعة نهائيًا/);
  assert.match(source, /حفظ نسخة تدقيقية/);
});


test("refundable third-party deposits have a separate analytic registry, picker, and statement", () => {
  assert.match(source, /securityDepositParty:"جهة التأمينات المستردة"/);
  assert.match(source, /registeredSecurityDepositParties=rows\(master\.securityDepositParties\)/);
  assert.match(source, /openQuickAdd\("securityDepositParties"/);
  assert.match(source, /securityDepositParties:\{label:'جهات التأمينات المستردة'/);
  assert.match(source, /\["securityDepositParties","جهات التأمينات المستردة"\]/);
  assert.match(source, /title="دليل جهات التأمينات المستردة"/);
  const statementStart=source.indexOf("const renderPartyStatements = function() {");
  const statementEnd=source.indexOf("const renderPartnerCurrent=()=>{",statementStart);
  const statementScreen=source.slice(statementStart,statementEnd);
  assert.match(statementScreen, /select\("نوع كشف الحساب",selectedCode/);
  assert.doesNotMatch(statementScreen, /typeOptions|setPartyStatement\(\{type:group\.type/);
  assert.match(indexHtml, /20261231-cheque-result-hover-tip-v4/);
});

test("refundable deposit quick coding works in journal entry, review editing, and legacy archive correction", () => {
  assert.match(source, /const analyticTypeForAccount=\(account,line\)=>/);
  assert.match(source, /if\(type==="securityDepositParty"\)return searchablePicker[\s\S]*openQuickAdd\("securityDepositParties",onChange/);
  assert.match(source, /analyticTypeForAccount\(account,line\)/);
  assert.match(source, /analyticPickerWithAdd\(/);
  assert.match(source, /button\("فتح واستكمال",\(\)=>\{setSelected\(item\);setTab\("review"\);openJournalModal\(item\);\}/);
  assert.match(source, /latest\.securityDepositParties/);
  const reviewEditor = source.slice(source.indexOf("const renderReviewJournalEditor="), source.indexOf("const renderReview="));
  assert.match(reviewEditor, /analyticPickerWithAdd\(/);
});


test("financial module uses the shared split attachment viewer and keeps source-record links", () => {
  assert.match(source, /props\.onAttachmentScreenChange\(/);
  assert.match(source, /props\.onOpenAttachment\(attachment,\(\)=>deleteStatementAttachment\(attachment,invoiceDocumentIdForAttachment\(attachment\)\)\)/);
  assert.ok(source.includes('props.onManageRecordAttachments(reference.entityType,reference.entityId,label,attachment=>deleteStatementAttachment'));
  assert.match(source, /button\('عرض',\(\)=>void openStatementAttachmentFile\(reference\)/);
});

test("application startup defers bulk user-directory and global-presence reads", () => {
  const directoryStart=indexHtml.indexOf("const needDirectory=()=>");
  const directoryEnd=indexHtml.indexOf("const needTasks=",directoryStart);
  assert.ok(directoryStart>=0&&directoryEnd>directoryStart);
  assert.doesNotMatch(indexHtml.slice(directoryStart,directoryEnd),/needDirectory\(\);/);
  assert.match(indexHtml,/if\(onlineUsersOpen\|\|tab==='financial'\|\|tab==='master'\)needDirectory\(\)/);
  const presenceStart=indexHtml.indexOf("// Presence for all employees is a potentially large collection");
  const presenceEnd=indexHtml.indexOf("// Subscribe to shared data only when a screen needs it",presenceStart);
  assert.ok(presenceStart>=0&&presenceEnd>presenceStart);
  const presenceEffect=indexHtml.slice(presenceStart,presenceEnd);
  assert.match(presenceEffect,/if\(!uid\|\|!onlineUsersOpen\)/);
  assert.match(presenceEffect,/presenceRef\.on\('value'/);
  assert.match(presenceEffect,/window\.clearInterval\(clockTimer\)/);
});

test("Firebase collection hydration batches child events instead of rendering once per row", () => {
  assert.match(indexHtml,/let rows=\[\],publishTimer=null/);
  assert.match(indexHtml,/const publishRows=\(\)=>\{/);
  assert.match(indexHtml,/publishTimer=window\.setTimeout\(\(\)=>\{publishTimer=null;setter\(rows\);\},75\)/);
  assert.match(indexHtml,/cancelPendingPublish/);
  assert.match(indexHtml,/\[currentUser\?\.uid,tab,assistantOpen,attachmentEntityType,onlineUsersOpen\]/);
});

test("production web build waits for runtime libraries and reports startup failures", () => {
  const buildScript = readFileSync(new URL("../scripts/build-web.mjs", import.meta.url), "utf8");
  assert.match(buildScript, /const appBootstrap =/);
  assert.match(buildScript, /window\.React && typeof window\.React\.createElement/);
  assert.match(buildScript, /cdn\.jsdelivr\.net\/npm\/react@18\.2\.0/);
  assert.match(buildScript, /window\.ReactDOM && typeof window\.ReactDOM\.createRoot/);
  assert.match(buildScript, /window\.firebase && typeof window\.firebase\.auth/);
  assert.match(buildScript, /window\.firebase && typeof window\.firebase\.database/);
  assert.match(buildScript, /window\.PEST_APP_BOOTED === true/);
  assert.match(buildScript, /تعذر تشغيل البرنامج/);
  assert.match(buildScript, /startupWatchdog = window\.setTimeout/);
  assert.match(buildScript, /25_000|25000/);
  assert.match(indexHtml, /window\.PEST_APP_BOOTED = true/);
});

test("PDF editing libraries are loaded only when attachment annotation needs them", () => {
  assert.doesNotMatch(indexHtml, /pdf\.js\/3\.11\.174\/pdf\.min\.js["']\s+async/);
  assert.doesNotMatch(indexHtml, /pdf-lib\/1\.17\.1\/pdf-lib\.min\.js["']\s+async/);
  assert.match(indexHtml, /window\.PEST_LOAD_OPTIONAL_LIBRARY\s*=\s*key\s*=>/);
  assert.match(indexHtml, /await window\.PEST_LOAD_OPTIONAL_LIBRARY\('pdfjs'\)/);
  assert.match(indexHtml, /await window\.PEST_LOAD_OPTIONAL_LIBRARY\('pdfLib'\)/);
});

test("financial statement attachment manager opens in a modal over the current screen", () => {
  assert.match(indexHtml, /onManageRecordAttachments=\{\(entityType,entityId,label,onDelete,onChanged\)=>\{openRecordAttachmentManager\(entityType,entityId,label,onDelete,onChanged\);\}\}/);
  assert.match(indexHtml, /expanded:true,loading:true,error:''/);
  assert.match(indexHtml, /screenAttachmentModalOpen&&attachmentManagerContext/);
  assert.match(indexHtml, /fixed inset-0 z-\[170\]/);
  assert.match(indexHtml, /renderRecordAttachments\(attachmentManagerContext\.entityType,attachmentManagerContext\.entityId,'',attachmentManagerContext\.onDelete\)/);
  const callback=indexHtml.slice(indexHtml.indexOf("onManageRecordAttachments="),indexHtml.indexOf(" externalPartyRequest=",indexHtml.indexOf("onManageRecordAttachments=")));
  assert.doesNotMatch(callback, /scrollIntoView/);
  assert.match(indexHtml, /data-record-attachment-manager="true"/);
  assert.match(indexHtml, /لا تملك صلاحية عرض مرفقات هذا السجل/);
});

test("financial statement rows expose direct attachment management for the original source record", () => {
  assert.match(source, /const manageableReferences=typeof props\.onManageRecordAttachments==="function"\?validReferences:\[\]/);
  assert.match(source, /manageableReferences\.map\(\(reference,index\)=>h\("button"/);
  assert.match(source, /props\.onManageRecordAttachments\(reference\.entityType,reference\.entityId,label,attachment=>deleteStatementAttachment/);
});


test("finance workspace does not show the removed global account and cost-center filter row", () => {
  assert.ok(source.includes("screenAccountFilter,setScreenAccountFilter"));
  assert.ok(source.includes("screenCostCenterFilter,setScreenCostCenterFilter"));
  assert.ok(source.includes("screenAccountFilterOptions="));
  assert.ok(source.includes("screenCostCenterFilterOptions="));
  assert.equal(source.includes("searchablePicker(t('الحساب','Account'),screenAccountFilter"), false);
  assert.equal(source.includes("searchablePicker(t('مركز التكلفة','Cost Center'),screenCostCenterFilter"), false);
  assert.equal(source.includes("مسح فلاتر الحساب ومركز التكلفة"), false);
  assert.ok(source.includes("const tableFieldText=(row,headers,kind)=>"));
  assert.ok(source.includes("tableFieldText(row,headers,'account')"));
  assert.ok(source.includes("tableFieldText(row,headers,'costCenter')"));
});
test("journal register filters entries by account code or account name across all journal lines", () => {
  assert.ok(source.includes("journalAccountSearch,setJournalAccountSearch"));
  const start = source.indexOf("const renderJournal = function()");
  const end = source.indexOf("const renderInvoices = function()", start);
  const journal = source.slice(start, end);
  assert.ok(start >= 0 && end > start, "journal register renderer must exist");
  assert.ok(journal.includes("const journalAccountNames=new Map(accounts.filter(function(item){return item&&item.code;})"));
  assert.ok(journal.includes("const accountFilteredJournalRows=allJournalRows.filter(function(entry){"));
  assert.ok(journal.includes("(Array.isArray(entry.lines)?entry.lines:[]).some(function(line){"));
  assert.ok(journal.includes("line.accountCode||line.account_code"));
  assert.ok(journal.includes("line.accountName||line.account_name||journalAccountNames.get(accountCode)"));
  assert.ok(journal.includes("normalizeJournalAccountFilter(accountCode+' '+accountName).includes(journalAccountNeedle)"));
  assert.ok(journal.includes("البحث عن حساب برقم الحساب أو اسمه"));
  assert.ok(journal.includes("setJournalAccountSearch('')"));
  assert.ok(journal.includes("accountFilteredJournalRows.length"));
  assert.ok(journal.includes("accountFilteredJournalRows.map"));
  assert.ok(indexHtml.includes("20261231-cheque-result-hover-tip-v4"));
});

test("financial attachment manager uses the financial API to unlink invoice metadata", () => {
  assert.match(source, /props\.onManageRecordAttachments\(reference\.entityType,reference\.entityId,label,attachment=>deleteStatementAttachment\(attachment,invoiceDocumentIdForAttachment\(attachment\)\),attachments=>\{/);
});


test("balance sheet and income statement render as styled continuous financial tables", () => {
  assert.match(source, /قائمة المركز المالي — جدول موحد/);
  assert.match(source, /قائمة الدخل — جدول موحد/);
  assert.match(source, /إجمالي الأصول المتداولة/);
  assert.match(source, /إجمالي الأصول غير المتداولة/);
  assert.match(source, /إجمالي الالتزامات وحقوق الملكية/);
  assert.match(source, /unclassifiedAssets/);
  assert.match(source, /incomeUnclassifiedExpenseRows/);
  assert.match(source, /pest-statement-section-main/);
  assert.match(source, /pest-statement-final-total/);
  assert.match(source, /pest-finance-table/);
  assert.match(indexHtml, /pest-finance-ui-refresh/);
  assert.match(indexHtml, /pest-statement-kpis/);
});

test("statement account drilldown and Excel export include full posted history", () => {
  assert.match(source, /accountDetailMovements=accountDetailData\?balanceFlat\.filter/);
  assert.match(source, /accountDetailHistoryNet=accountDetailMovements\.reduce/);
  assert.match(source, /accountSheetByCode/);
  assert.match(source, /Target:"#'/);
  assert.match(source, /ACC_/);
});

test("rounding and party residuals create reviewable draft journals, not automatic postings", () => {
  assert.match(source, /roundingThreshold:1,partyThreshold:10/);
  assert.match(source, /roundingCandidates/);
  assert.match(source, /smallPartyCandidates/);
  assert.match(source, /prepareSmallBalanceAdjustment/);
  assert.match(source, /لم يتم ترحيل أي مبلغ تلقائيًا/);
  assert.match(source, /protectedAdjustmentCodes/);
});


test("party statements recover explicitly tagged posted journal lines when a legacy party index is incomplete", () => {
  const loader = source.slice(source.indexOf("const loadParty=async()=>{"), source.indexOf("const loadPartnerCurrentAccounts=async"));
  assert.match(loader, /api\('\?resource=party&type='/);
  assert.match(loader, /balanceFlat\.forEach\(line=>/);
  assert.match(loader, /lineType!==requestedType\|\|lineId!==requestedId/);
  assert.match(loader, /byLine\.has\(key\)/);
});

test("comprehensive search is available inside each financial table and the obsolete global current-screen search is removed", () => {
  const table = source.slice(source.indexOf("const table=(headers,data,scrollStyle,options)=>{"), source.indexOf("const noticeElement="));
  assert.match(table, /بحث شامل/);
  assert.match(table, /screenSearchText\(row\)/);
  assert.doesNotMatch(source, /بحث في بيانات الشاشة الحالية/);
  assert.doesNotMatch(source, /Search current screen data/);
});


test("CRM customer and supplier statement is connected to the posted financial party ledger and supports name/code search", () => {
  assert.match(indexHtml, /resource=party&type=/);
  assert.match(indexHtml, /Search by customer \/ supplier name or code/);
  assert.match(indexHtml, /بحث باسم العميل \/ المورد أو رقمه/);
  assert.match(indexHtml, /accountStatementDisplayRows/);
  assert.match(indexHtml, /accountStatementDebit/);
  assert.match(indexHtml, /accountStatementCredit/);
});


test("comprehensive journal search includes hidden line-level account, party and cost-center data", () => {
  assert.match(source, /node\.props&&node\.props\['data-search'\]/);
  assert.match(source, /const journalRecordSearchText=function\(record\)/);
  assert.match(source, /journalPartyByCode\.get\(partyId\)/);
  assert.match(source, /journalCenterByCode\.get\(centerCode\)/);
  assert.match(source, /'data-search':journalRecordSearchText\(x\)/);
  assert.match(indexHtml, /20261231-cheque-result-hover-tip-v4/);
});


test("statement descriptions open full journal details and load an uncached journal by ID", () => {
  assert.match(source, /const openStatementJournal=async journalId=>/);
  assert.match(source, /api\('\?resource=document&id='/);
  assert.match(source, /const statementDescriptionLink=\(line,description\)=>/);
  assert.match(source, /statementJournalRemote/);
  assert.match(source, /statementJournalLoadingId===statementJournalId/);
  const partner = source.slice(source.indexOf("const renderPartnerCurrent=()=>{"), source.indexOf("const renderCostCenterAnalysis"));
  assert.match(partner, /statementDescriptionLink\(line,line\.description\)/);
  assert.match(partner, /statementDescriptionLink\(\{journalId:linkedJournalId\},transaction\.description\)/);
  const partyStatements = source.slice(source.indexOf("const renderPartyStatements"), source.indexOf("const renderPartnerCurrent=()=>{"));
  assert.match(partyStatements, /statementDescriptionLink\(line,line\.description\|\|line\.journalDescription\)/);
});


test("statement journal and account detail dialogs are mounted globally, and any statement row opens its journal", () => {
  assert.match(source, /const statementJournalRowProps=line=>/);
  assert.match(source, /onClick:event=>\{if\(!isInteractiveTarget\(event\)\)openFromRow\(\);\}/);
  assert.match(source, /statementJournalRowProps\(line\)/);
  assert.match(source, /noticeElement,content,accountDetailModal,statementJournalModal,renderQuickAdd\(\)/);
  assert.doesNotMatch(source, /selectedEntity\?statementJournalModal:null/);
  assert.doesNotMatch(source, /accountDetailModal,statementJournalModal\s*\)\s*;/);
  const partner = source.slice(source.indexOf("const renderPartnerCurrent=()=>{"), source.indexOf("const renderCostCenterAnalysis"));
  assert.match(partner, /statementJournalRowProps\(line\)/);
  assert.match(partner, /statementJournalRowProps\(\{journalId:linkedJournalId\}\)/);
  assert.match(partner, /marker\.pending===true\|\|marker\.pendingJournalId\|\|marker\.pendingTransferId/);
});

test("statement journal actions return the original entry to review before it can appear in posted statements again", () => {
  assert.match(source, /button\('تعديل \/ فك الترحيل وإرجاع للمراجعة',\(\)=>void unpostJournalDocument\(statementJournal\)/);
  assert.match(source, /unpostJournalDocument=async\(doc\)=>/);
  assert.match(source, /setTab\("review"\)/);
  assert.match(source, /statementJournalPosted\?h\('p'.*لن يظهر في الكشوف المرحلة حتى إعادة اعتماده/);
  assert.match(source, /button\(statementJournalPosted&&!statementJournalManual\?'حذف القيد ومصدره':'حذف القيد'/);
});


test("bank statement importer detects Jasper report header rows, reads Credit/Debit and preserves statement metadata", () => {
  assert.match(source, /sheet_to_json\(sheet,\{header:1,defval:"",raw:true\}\)/);
  assert.match(source, /names\.some\(x=>x==="transdate"\|\|x==="transactiondate"\|\|x==="date"\)/);
  assert.match(source, /transactiondescription/);
  assert.match(source, /valuedate/);
  assert.match(source, /creditCol/);
  assert.match(source, /debitCol/);
  assert.match(source, /balanceCol/);
  assert.match(source, /bankAccountNumber/);
  assert.match(source, /sourceFileName:file\.name/);
  assert.match(source, /multiple:true/);
});


test("Jasper bank statements with Transaction Type and Amount columns are accepted and debit amounts remain positive", () => {
  assert.match(source, /const hasAmountByTransactionType=/);
  assert.match(source, /names\.some\(x=>x==="transactiontype"\|\|x==="type"\|\|x==="نوعالحركة"\)/);
  assert.match(source, /names\.some\(x=>x\.includes\("amount"\)\|\|x==="مبلغ"\|\|x==="القيمة"\)/);
  assert.match(source, /hasSeparateDebitCredit\|\|hasAmountByTransactionType/);
  assert.match(source, /const credit=Math\.abs\(parseAmount/);
  assert.match(source, /const typeText=normalizeHeader\(transactionType\)/);
  assert.match(source, /credit\|deposit\|incoming\|وارد\|دائن/);
  assert.match(source, /debit\|withdrawal\|outgoing\|صادر\|مدين/);
});

test("bank drafts render double-entry previews and clearly state that balances remain unchanged before approval", () => {
  assert.match(source, /const proposals=movements\.flatMap/);
  assert.match(source, /const pair=incoming\?\[\[bankLabel,amount,0\],\[offsetLabel,0,amount\]\]:\[\[offsetLabel,amount,0\],\[bankLabel,0,amount\]\]/);
  assert.match(source, /هذه معاينة قيود مسودة وليست قيودًا مرحلة/);
  assert.match(source, /لن تؤثر على كشف الأستاذ أو رصيد البنك قبل المراجعة والاعتماد/);
  assert.match(source, /إرسال الحركات إلى المراجعة/);
});

test("bank statement coding is reviewed before posting and can reuse saved analytic coding rules", () => {
  assert.match(source, /action:"prepareBankImport"/);
  assert.match(source, /action:"sendBankImportForReview"/);
  assert.match(source, /\?resource=bank/);
  assert.match(source, /كشوف الحساب البنكي المحفوظة/);
  assert.match(source, /action:"setBankOffset"/);
  assert.match(source, /rememberRule:selected\.rememberCodingRule!==false/);
  assert.match(source, /bankAnalyticOptionsFor/);
  assert.match(source, /القيد المقترح/);
  assert.match(apiSource, /bankCodingRules/);
  assert.match(apiSource, /duplicate_review/);
  assert.match(apiSource, /validateJournal\(\{date:doc\.date,lines\},chart,centers\)/);
  assert.match(apiSource, /codingSource:chequeMatch&&chequeMatch\.status==="matched"\?"cheque_match":rule\?"learned_rule":""/);
});

test("project events use searchable project-scoped party selection and document-assisted OCR", () => {
  assert.match(indexHtml, /id="project-event-actions"/);
  assert.match(indexHtml, /id="project-event-parties"/);
  assert.match(indexHtml, /Search project-linked customers \/ suppliers/);
  assert.match(indexHtml, /action:'ocrProjectEvent'/);
  assert.match(indexHtml, /projectEvent\.netTotal/);
  assert.match(indexHtml, /projectEvent\.taxAmount/);
  assert.match(apiSource, /accountCode:"1410",debit:taxAmount/);
  assert.match(apiSource, /accountCode:"2110",debit:0,credit:taxAmount/);
  assert.match(apiSource, /Math\.abs\(invoiceNetTotal\+invoiceTaxAmount-amount\)>0\.01/);
  assert.match(indexHtml, /scanProjectEventDocument/);
  assert.match(apiSource, /if\(action==="ocrProjectEvent"\)/);
  assert.match(apiSource, /needsHumanReview:true/);
  assert.match(apiSource, /لا يمكن العثور على الطرف|غير مرتبط بهذا المشروع/);
});

test("financial project centers show posted revenue, expenses and net project result", () => {
  assert.match(source, /تحليل إيرادات ومصروفات المشروعات حسب مركز التكلفة/);
  assert.match(source, /const expenses=values\.expenseDebit-values\.expenseCredit,revenue=values\.revenueCredit-values\.revenueDebit,net=revenue-expenses/);
  assert.match(apiSource, /sourceJournalId:doc\.id/);
  assert.match(apiSource, /const isManualSalesJournal=!\["invoice","salesInvoiceCogs","salesInvoiceCogsReversal","stockIssue","stockIssueReversal","journalReversal","journalRevision"\]\.includes/);
});

test("custody financial movements cannot be deleted and must use reviewed reversal events", () => {
  assert.match(indexHtml, /reverseCashCustodyMovement/);
  assert.match(indexHtml, /reverseCashCustodyTransaction/);
  assert.match(indexHtml, /لا يجوز حذف حركة عهدة لها قيمة أو أثر على المشروع أو الحسابات/);
  assert.match(apiSource, /if\(action==="reverseCashCustodyTransaction"\)/);
  assert.match(apiSource, /original_pending_review/);
  assert.match(apiSource, /reversedByJournalId/);
});

test("Firebase custody rules block deleting non-empty or financially linked movements", () => {
  const writeRule=custodyRules.rules.cashCustodies.$ownerUid.transactions.$transactionId[".write"];
  assert.match(writeRule, /data\.child\('amount'\)\.val\(\) === 0/);
  assert.match(writeRule, /!data\.child\('financialDocumentId'\)\.exists\(\)/);
  assert.match(writeRule, /!data\.child\('financialJournalId'\)\.exists\(\)/);
  assert.match(writeRule, /!data\.child\('financialReviewStatus'\)\.exists\(\)/);
  assert.match(writeRule, /!data\.child\('linkedProjectEventId'\)\.exists\(\)/);
});


test("daily and review journal amount inputs automatically fill the remaining opposite-side balance without overwriting manual values", () => {
  assert.ok(source.includes("const rebalanceJournalLines=(lines,index,key,value,managedCell)=>"));
  assert.ok(source.includes("rebalanceJournalLines(journal.lines,i,k,v,journalAutoBalance)"));
  assert.ok(source.includes("rebalanceJournalLines(journalModalDraft.lines||[],index,key,value,journalModalAutoBalance)"));
  assert.ok(source.includes("if(editingManaged)return {lines:nextLines,autoCell:null}"));
  assert.ok(source.includes('const side=difference>0?"credit":"debit"'));
  assert.ok(source.includes("يمكنك تعديل القيمة يدويًا"));
  assert.ok(source.includes("20261231-cheque-result-hover-tip-v4"));
});


test("record attachment controls launch a modal instead of inserting file sections into the current screen", () => {
  assert.doesNotMatch(indexHtml, /tab!=='appLauncher'&&screenAttachmentContext&&renderRecordAttachments/);
  assert.match(indexHtml, /renderRecordAttachmentLauncher\('project',p\.code/);
  assert.match(indexHtml, /renderRecordAttachmentLauncher\('task',task\.id/);
  assert.match(indexHtml, /إدارة المرفقات/);
});


test("financial statement attachment icon and count update immediately after modal Save", () => {
  assert.match(source, /props\.onManageRecordAttachments\(reference\.entityType,reference\.entityId,label,attachment=>deleteStatementAttachment/);
  assert.match(source, /attachments=>\{\s*const key=statementAttachmentKey\(reference\)/);
  assert.match(source, /statementAttachmentCacheRef\.current\.add\(key\)/);
  assert.match(source, /setStatementAttachmentIndex\(previous=>Object\.assign\(\{\},previous,\{\[key\]:normalized\}\)\)/);
});


test("invoice OCR opens a dedicated review for missing parties and stock items and links saved codes to the invoice", () => {
  assert.ok(source.includes("const detectedCodingSuggestions={party:extractedParty&&!matchedParty&&!directionMismatch?"));
  assert.ok(source.includes("setInvoiceCodingModalOpen(Boolean(detectedCodingSuggestions.party||(detectedCodingSuggestions.items||[]).length))"));
  assert.ok(source.includes("const invoiceCodingModal=invoiceCodingModalOpen&&suggestionCards.length"));
  assert.ok(source.includes("مراجعة وتكويد البيانات غير المسجلة"));
  assert.ok(source.includes("openQuickAdd('parties',(code,createdItem)=>"));
  assert.ok(source.includes("partyId:code,partyName:partyName(saved),partyTaxNumber:partyTaxNumber(saved)"));
  assert.ok(source.includes("openQuickAdd('items',(code,savedItem)=>"));
  assert.ok(source.includes("itemCode:code"));
  assert.ok(source.includes("بعد الحفظ سيتم اختيار الطرف والصنف تلقائيًا في الفاتورة"));
});

test("invoice editor uses one ordered panel and hides comprehensive search from correction and accounting-preview tables", () => {
  assert.ok(source.includes("const invoiceEditorPanel=panel('فاتورة العملاء والموردين'"));
  assert.ok(source.includes("const table=(headers,data,scrollStyle,options)=>"));
  assert.ok(source.includes("const showSearch=!(options&&options.hideSearch)"));
  assert.ok(source.includes("previewRows,null,{hideSearch:true}"));
  assert.ok(source.includes("correctionRows,null,{hideSearch:true}"));
  const invoicePanelAt = source.indexOf("const invoiceEditorPanel=panel('فاتورة العملاء والموردين'");
  const renderEndAt = source.indexOf("return h('div',{className:'space-y-4'},invoiceDecisionDoc?decisionPanel:null,invoiceEditorPanel", invoicePanelAt);
  assert.ok(invoicePanelAt >= 0 && renderEndAt > invoicePanelAt);
  const grouped = source.slice(invoicePanelAt, renderEndAt);
  const orderedSections = [
    "invoiceHead",
    "otherTaxesPanel",
    "journalPreview",
    "invoiceLines",
    "delegationPanel",
    "totalsBox"
  ].map(token => grouped.indexOf(token));
  assert.ok(orderedSections.every(index => index >= 0));
  assert.deepEqual(orderedSections, orderedSections.slice().sort((a,b) => a-b));
});

test("invoice coding uses in-screen quick-add and closes only after the final uncoded record is saved", () => {
  assert.ok(source.includes("openQuickAdd('parties',(code,createdItem)=>"));
  assert.ok(source.includes("openQuickAdd('items',(code,savedItem)=>"));
  assert.ok(source.includes("if(!(ocrSuggestions.items||[]).length)setInvoiceCodingModalOpen(false)"));
  assert.ok(source.includes("if(!ocrSuggestions.party&&!remainingItems.length)setInvoiceCodingModalOpen(false)"));
  assert.ok(source.includes("partyId:code,partyName:partyName(saved),partyTaxNumber:partyTaxNumber(saved)"));
  assert.ok(source.includes("itemCode:code"));
  assert.ok(source.includes('window.PEST_FINANCE_MODULE_VERSION="20261231-cheque-result-hover-tip-v4"'));
});


test("invoice accounting proposal allows editing account, description and cost center and persists them for approval", () => {
  assert.match(source,/const invoiceJournalOverride=\(key,fieldName,fallback\)=>/);
  assert.match(source,/const updateInvoiceJournalOverride=\(key,fieldName,value\)=>/);
  assert.match(source,/journalLineOverrides:Object\.assign\(\{\},invoice\.journalLineOverrides\|\|\{\}\)/);
  assert.match(source,/journalLineOverrides:Object\.assign\(\{\},doc\.journalLineOverrides\|\|\{\}\)/);
  assert.match(source,/const lineKey='invoiceLine:'\+index/);
  assert.match(source,/const key='primaryVat'/);
  assert.match(source,/const partyKey='party'/);
  assert.match(source,/يمكنك تعديل الحساب والبيان ومركز التكلفة والطرف التحليلي والمدين والدائن لكل سطر/);
  assert.match(source,/const invoiceAccountChoices=posting\.map/);
  assert.match(source,/manualJournalLines/);
  assert.match(source,/＋ إضافة سطر للقيد/);
  assert.match(source,/مدين/);
  assert.match(source,/دائن/);
  assert.doesNotMatch(source,/حساب ضريبة القيمة المضافة \(ثابت\)/);
  assert.doesNotMatch(source,/حساب ثابت مرتبط بحركة المخزون/);
  assert.match(apiSource,/invoiceJournalOverrideErrors\(inv,chart,centers\)/);
  assert.match(apiSource,/applyInvoiceJournalOverride\(inv,"invoiceLine:"\+lineIndex,generated\)/);
  assert.match(apiSource,/applyInvoiceJournalOverride\(inv,"party"/);
  assert.doesNotMatch(apiSource,/حساب ضريبة القيمة المضافة الأساسية ثابت على/);
  assert.doesNotMatch(apiSource,/حساب بند المخزون في فاتورة المشتريات ثابت على/);
});



test("invoice account changes synchronize analytical fields and convert stock-recognized purchase items to expenses", () => {
  assert.match(source,/const updateInvoiceJournalAccount=\(key,value,forcedType\)=>/);
  assert.match(source,/const updateReviewInvoiceAccount=\(line,value\)=>/);
  assert.match(source,/kind:"service",accountCode:String\(value\)/);
  assert.match(apiSource,/function normalizeInvoiceStockExpenseLines\(inv,chart\)/);
  assert.match(apiSource,/if\(value\.partyType!==undefined\)row\.partyType=/);
  assert.match(apiSource,/if\(value\.partyId!==undefined\)row\.partyId=/);
});

test("customer and supplier invoice journal preview displays the analytic party for party-control and analytic accounts", () => {
  assert.match(source,/const invoiceAnalyticPartyType=invoice\.type==='purchase'\?'vendor':'customer'/);
  assert.match(source,/const invoiceAnalyticPartyControl=\(accountCode,key,forcedType,basePartyId\)=>/);
  assert.match(source,/invoiceAnalyticPartyControl\(accountCode,key,options\.partyType,options\.partyId\)/);
  assert.match(source,/analyticPickerWithAdd\('الطرف التحليلي'/);
  assert.match(source,/table\(\['الحساب المحاسبي','البيان','مركز التكلفة','الطرف التحليلي','مدين','دائن','إجراء'\]/);
  assert.match(source,/20261231-cheque-result-hover-tip-v4/);
});

test("invoice entry and reviewer correction expose warehouse selection and backend rejects unknown warehouse codes", () => {
  assert.match(source,/const warehouseOptions=\[\{value:'default',label:'المخزن الافتراضي'\}\]/);
  assert.match(source,/select\('المخزن',line\.warehouseCode\|\|'default'/);
  assert.match(apiSource,/resolveInvoiceFingerprintDuplicate=async\(fingerprint,currentDocumentId=/);
  assert.match(apiSource,/const terminal=\["cancelled","canceled","deleted","rejected"\]/);
  assert.match(apiSource,/كود المخزن .* غير موجود أو غير نشط في دليل المخازن/);
  assert.match(apiSource,/warehouses\/default/);
  assert.match(apiSource,/kind==="warehouses"&&code==="default"/);
});

 
test("treasury screen supports receipt and payment vouchers, invoice settlement, journal editing, balances, printing and compact attachments", () => {
  assert.match(source, /supplier_refund/);
  assert.match(source, /customer_refund/);
  assert.match(source, /linkedInvoiceId/);
  assert.match(source, /linkedInvoices=/);
  assert.match(source, /documentNumber/);
  assert.match(source, /الرصيد الفعلي — يشمل الحركات المعلقة/);
  assert.match(source, /الرصيد بعد الاعتماد/);
  assert.match(source, /قيد اليومية المقترح — قابل للتعديل/);
  assert.match(source, /printCashVoucher/);
  assert.match(source, /إضافة مرفق آخر/);
  assert.match(source, /رفع القيود السابقة/);
  assert.match(source, /renderReviewCashJournalEditor/);
  assert.match(source, /action:"updateReviewCash"/);
  assert.match(source, /renderReviewInvoiceJournalEditor/);
  assert.ok(source.includes("journalLineOverrides:selected.journalLineOverrides"));
  assert.match(apiSource, /action==="updateReviewCash"/);
  assert.match(apiSource, /linkedInvoiceAppliedAmount/);
  assert.ok(apiSource.includes("documentNumber:doc.documentNumber"));
  const reviewStart=source.indexOf("const renderReview=()=>");
  const cashAttachStart=source.indexOf("(selected.type==='invoice'||selected.type==='cash')",reviewStart);
  const cashAttachEnd=source.indexOf("selected.type==='bankLine'?",cashAttachStart);
  const attachmentPanel=source.slice(cashAttachStart,cashAttachEnd);
  assert.ok(cashAttachStart>reviewStart&&cashAttachEnd>cashAttachStart);
  assert.match(attachmentPanel, /hideSearch:true/);
  assert.doesNotMatch(attachmentPanel, /بحث شامل/);
});


test("treasury review editors display customer, supplier and employee analytic parties on journal lines", () => {
  assert.match(source, /const analyticSummary=line=>/);
  assert.match(source, /الطرف التحليلي/);
  assert.match(source, /analyticTypeForAccount\(account,line\)/);
  assert.match(source, /analyticPartyOptions\(type,line\.accountCode,line\.partyId\)/);
});

test("treasury vouchers offer party-specific searchable invoice selection with Enter and mouse choice", () => {
  assert.match(source, /const linkedInvoices=isCustomer\|\|isSupplier\?partyInvoiceOptions/);
  assert.match(source, /partyInvoiceOptions\(isCustomer\?"customer":"vendor",cash\.partyId\)/);
  assert.match(source, /LEGACY-JOURNAL-/);
  assert.match(source, /searchablePicker\("الفواتير المفتوحة للطرف المحدد"/);
  assert.match(source, /onKeyDown:e=>\{if\(e\.key==='Escape'\).*else if\(e\.key==='Enter'&&matches\.length/);
  assert.match(source, /cash-linked-invoice-/);
});

test("treasury account statement includes account journal movements and exposes search filters and journal drill-through", () => {
  assert.match(source, /const cashStatementRowMap=new Map\(\)/);
  assert.match(source, /\[\.\.\.journalRecords,\.\.\.balanceJournals,\.\.\.periodJournals\]/);
  assert.match(source, /cashStatementFilters\.search/);
  assert.match(source, /cashStatementFilters\.movementType/);
  assert.match(source, /cashStatementFilters\.status/);
  assert.match(source, /cashStatementFilters\.direction/);
  assert.match(source, /cashStatementFilters\.from/);
  assert.match(source, /cashStatementFilters\.to/);
  assert.match(source, /openStatementJournal\(row\.journalId\)/);
  assert.match(source, /كشف حساب الخزينة/);
});

test("employee treasury movements require an active linked user and expose other and expense advances", () => {
  assert.match(source, /movementLabels=\{[^}]*other:"أخرى"/);
  assert.match(source, /employee_advance_expense:"سلفة كمصروف لموظف"/);
  assert.match(source, /employeeAnalyticOptions=activeEmployees\.map\(user=>\(\{value:String\(user\.uid\),label:/);
  assert.match(source, /employeeAnalyticName=uid=>\{const user=activeEmployees\.find\(item=>String\(item\.uid\)===String\(uid\)\)/);
  assert.match(source, /يجب ربط كود الموظف بمستخدم داخلي نشط/);
  assert.match(apiSource, /employee_advance_expense/);
});


test("treasury custody and advance choices are visible in the first dropdown results and show the employee analytic name", () => {
  const cashStart = source.indexOf("const renderCash=()=>{");
  const cashEnd = source.indexOf("const renderBank=()=>{", cashStart);
  const cashScreen = source.slice(cashStart, cashEnd);
  assert.match(cashScreen, /employee_custody:"العهد — تسليم عهدة لموظف",employee_advance:"السلف — صرف سلفة لموظف",employee_custody_return:/);
  assert.match(cashScreen, /searchablePicker\("الطرف التحليلي — اسم الموظف \/ المستلم",cash\.employeeUid/);
  assert.match(cashScreen, /employeeAnalyticOptions=activeEmployees\.map\(user=>/);
  assert.match(cashScreen, /employeeAnalyticName\(line\.partyId\)/);
});

test("personal custody workspace displays approved recoverable and expensed employee advances separately", () => {
  assert.match(indexHtml, /listEmployeeAdvanceRecords/);
  assert.match(indexHtml, /cashCustodyAdvanceRows/);
  assert.match(indexHtml, /سجل السلف للموظف/);
  assert.match(indexHtml, /السلفة المستحقة قابلة للاسترداد/);
  assert.match(indexHtml, /employeeAdvanceExpenseTotal|cashCustodyAdvanceExpenseTotal/);
  assert.match(indexHtml, /20261231-cheque-result-hover-tip-v4/);
});


test("cashier statement loads from the cash-permission API, shows loading errors, and drills to journal", () => {
  assert.match(source, /api\("\?resource=cashStatement&accountCode="\+encodeURIComponent/);
  assert.match(source, /cashStatementRemoteLoaded\?cashStatementRemoteRows:cashStatementLocalRows/);
  assert.match(source, /cashStatementRemoteLoading/);
  assert.match(source, /cashStatementRemoteError/);
  assert.match(source, /openStatementJournal\(row\.journalId\)/);
  assert.match(apiSource, /if\(res==="cashStatement"\)/);
  assert.match(apiSource, /requireFinanceArea\("cash","view"\)/);
});


test("treasury party picker can switch parties with mouse or keyboard and global finance dropdowns support arrow navigation", () => {
  assert.match(source, /onMouseDown:e=>e\.preventDefault\(\)/);
  assert.match(source, /partyPickerActiveIndex/);
  assert.match(source, /e\.key==='ArrowDown'\|\|e\.key==='ArrowUp'/);
  assert.match(source, /chooseParty\(matches\[activeIndex\]\)/);
  assert.match(source, /إزالة الطرف/);
  assert.match(source, /journalPickerActiveIndex/);
  assert.match(source, /choose\(matches\[Math\.max\(0,Math\.min\(matches\.length-1,journalPickerActiveIndex\[searchKey\]\|\|0\)\)\]\)/);
  assert.match(source, /employee_advance:"السلف — صرف سلفة لموظف"/);
  assert.match(source, /const isAdvance=movement==="employee_advance"/);
  assert.match(source, /const employeeAnalyticType=isCustody\?"employeeCustody":"employeeAdvance"/);
  assert.match(source, /employeeUid\);/);
});

test("treasury party picker can clear a selected customer or supplier and the invoice list includes legacy journal entries", () => {
  assert.match(source, /allowClear=false/);
  assert.match(source, /إزالة الطرف/);
  assert.match(source, /onChange\(null\);setQuery\(''\)/);
  assert.match(source, /linkedInvoiceSourceType:""/);
  assert.match(source, /const linkedInvoices=isCustomer\|\|isSupplier\?partyInvoiceOptions/);
  assert.match(source, /LEGACY-JOURNAL-/);
  assert.match(source, /الفاتورة غير المسددة/);
  assert.match(source, /updateJ\(index,'linkedInvoiceId',v\)/);
  assert.match(source, /الطرف التحليلي: /);
  assert.match(source, /const lineRows=previewLines\.map/);
  assert.match(source, /line\.partyId===cash\.partyId&&cash\.partyName\?cash\.partyName/);
  assert.match(source, /const invoiceControlAccount=/);
  assert.match(source, /الفاتورة غير المسددة/);
  assert.match(apiSource, /resolveOpenInvoiceLink/);
  assert.match(apiSource, /linkedInvoiceId:l.linkedInvoiceId/);
});



test("tax reports use exact date filters and include every posted journal tax line without requiring a linked invoice", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(taxStart >= 0 && taxEnd > taxStart);
  assert.ok(tax.includes('taxPeriod.from'));
  assert.ok(tax.includes('taxPeriod.to'));
  assert.ok(tax.includes("const journalsInPeriod=journals.filter(journal=>inRange(journal.date))"));
  assert.ok(tax.includes("const taxRows=journalsInPeriod.flatMap"));
  assert.ok(tax.includes("const vatPurchaseRows=taxRows.filter(row=>row.type==='vat_input'&&!row.isRefund&&!row.isCreditNote)"));
  assert.ok(tax.includes("const vatPurchaseCreditNoteRows=taxRows.filter(row=>row.type==='vat_input'&&row.isCreditNote)"));
  assert.ok(tax.includes("const vatSalesRows=taxRows.filter(row=>row.type==='vat_output'&&!row.isPayment&&!row.isCreditNote)"));
  assert.ok(tax.includes("const vatSalesCreditNoteRows=taxRows.filter(row=>row.type==='vat_output'&&row.isCreditNote)"));
  assert.ok(tax.includes("const vatPaymentRows=taxRows.filter(row=>row.type==='vat_output'&&row.isPayment&&!row.isCreditNote)"));
  assert.ok(tax.includes("if(!type||Math.abs(debit)+Math.abs(credit)<0.005)return null"));
  assert.ok(tax.includes("openStatementJournal(row.journal.id)"));
  assert.ok(!tax.includes("invoicePairs"));
  assert.ok(!tax.includes("linkedJournal(doc,'invoice')"));
});

test("VAT period summary nets every posted VAT journal line, including output settlements and input refunds", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("const openingVat="));
  assert.ok(tax.includes("const vatPayments=vatPaymentRows.reduce"));
  assert.ok(tax.includes("const vatRefunds=vatRefundRows.reduce"));
  assert.ok(tax.includes("const periodVatMovement=taxRows.filter(row=>row.isVat).reduce"));
  assert.ok(tax.includes("const closingVat=openingVat+periodVatMovement"));
  assert.ok(tax.includes("رصيد آخر الفترة بعد جميع القيود"));
});

test("VAT classification follows the current posted-line account instead of stale invoice tax metadata", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("const configuredAccountType=String(account&&account.taxType||accountTaxType||'').toLowerCase()"));
  assert.ok(tax.includes("if(accountCode==='1410')return 'vat_input'"));
  assert.ok(tax.includes("if(accountCode==='2110')return 'vat_output'"));
  assert.ok(tax.includes("if(['vat_input','vat_output'].includes(configuredAccountType))return configuredAccountType"));
  assert.ok(tax.includes("Old taxType/taxCode metadata on an invoice line is not sufficient after its account is changed"));
});

test("VAT report displays invoice base, VAT and gross totals and separates payment rows from output VAT sales", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("const vatHeaders="));
  assert.ok(tax.includes("الإجمالي قبل الضريبة"));
  assert.ok(tax.includes("ضريبة القيمة المضافة"));
  assert.ok(tax.includes("إجمالي الفاتورة"));
  assert.ok(tax.includes("const vatTableRows=list=>"));
  assert.ok(tax.includes("const groupVatRows=list=>"));
  assert.ok(tax.includes("const grouped=groupVatRows(list)"));
  assert.ok(tax.includes("const vatPaymentRows=taxRows.filter(row=>row.type==='vat_output'&&row.isPayment&&!row.isCreditNote)"));
  assert.ok(tax.includes("const vatNetDifference=salesVat-purchaseVat"));
  assert.ok(tax.includes("const paymentRows=taxTableRows(vatPaymentRows)"));
});

test("VAT Excel export matches standard financial report styling and preserves numeric amounts", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("const vatRowsForExcel="));
  assert.ok(tax.includes("vatRowsForExcel=list=>groupVatRows(list)"));
  assert.ok(tax.includes("const summaryExcelRows=["));
  assert.ok(tax.includes("typeof cell.v==='number'"));
  assert.ok(tax.includes("cell.t='n'"));
  assert.ok(tax.includes("cell.z=amountFormat"));
  assert.ok(tax.includes("numFmt:amountFormat"));
  assert.ok(tax.includes("fgColor:{rgb:'17365D'}"));
  assert.ok(tax.includes("fgColor:{rgb:'1F4E78'}"));
  assert.ok(tax.includes("fgColor:{rgb:'EAF0F6'}"));
  assert.ok(tax.includes("bodyStripe%2===0?'F3F6FA':'FFFFFF'"));
  assert.ok(tax.includes("sheet['!merges']=[{s:{r:0,c:0},e:{r:0,c:lastColumn}},...sectionMerges]"));
  assert.ok(tax.includes("sheet['!pageSetup']={orientation:'landscape',fitToWidth:1,fitToHeight:0}"));
  assert.ok(tax.includes("sheet['!autofilter']={ref:'A'+(firstDetailHeader+1)+':'+cellAt(lastDetailRow,lastColumn)}"));
  assert.ok(tax.includes("sheet['!views']=[{RTL:true,state:'frozen',ySplit:5,topLeftCell:'A6'}]"));
});

test("withholding and addition reports include purchases, sales, independent journals and receivable/payable sides", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("const withholdingRows=taxRows.filter(row=>row.type==='withholding')"));
  assert.ok(tax.includes("const additionRows=taxRows.filter(row=>row.type==='addition')"));
  assert.ok(tax.includes("['purchase','sales','independent'].forEach(category=>"));
  assert.ok(tax.includes("['forUs','againstUs'].forEach(side=>"));
  assert.ok(tax.includes("account.type==='asset'?'forUs':account&&account.type==='liability'?'againstUs':'unclassified'"));
  assert.ok(tax.includes("journalCategory=journal=>"));
  assert.ok(tax.includes("ضرائب الخصم والإضافة — مشتريات ومبيعات وقيود يومية"));
});

test("tax Excel selector exports comprehensive taxes to separate worksheets and keeps VAT sections together", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("const taxExportOptions=["));
  assert.ok(tax.includes("{value:'all',label:'تقرير شامل للضرائب'}"));
  assert.ok(tax.includes("{value:'vat_input',label:'ضرائب قيمة مضافة مدخلات'}"));
  assert.ok(tax.includes("{value:'vat_output',label:'ضرائب قيمة مضافة مخرجات'}"));
  assert.ok(tax.includes("{value:'vat_all',label:'ضرائب القيمة المضافة — مدخلات ومخرجات وسدادات وملخص'}"));
  assert.ok(tax.includes("{value:'withholding_sales',label:'ضرائب خصم وإضافة مبيعات'}"));
  assert.ok(tax.includes("{value:'withholding_purchase',label:'ضرائب خصم وإضافة مشتريات'}"));
  assert.ok(tax.includes("...extraTaxExportOptions"));
  assert.ok(tax.includes("select('نوع التقرير للتصدير',taxExportType,value=>setTaxExportType(value),taxExportOptions)"));
  assert.ok(tax.includes("case 'all':"));
  assert.ok(tax.includes("appendStyledTaxSheet('القيمة المضافة','تقرير شامل — ضريبة القيمة المضافة',vatAllSections())"));
  assert.ok(tax.includes("appendTaxTypeSheet('withholding',withholdingRows)"));
  assert.ok(tax.includes("appendTaxTypeSheet('addition',additionRows)"));
  assert.ok(tax.includes("extraTaxTypes.filter(type=>type!=='withholding_addition').forEach(type=>appendTaxTypeSheet(type,taxRows.filter(row=>row.type===type)))"));
  assert.ok(tax.includes("book_append_sheet(workbook,sheet,sheetName)"));
  assert.ok(tax.includes("switch(taxExportType)"));
});

test("tax Excel exports provide distinct input VAT, output VAT, combined VAT, and sales/purchase withholding reports", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("case 'vat_input':"));
  assert.ok(tax.includes("case 'vat_output':"));
  assert.ok(tax.includes("case 'vat_all':"));
  assert.ok(tax.includes("case 'withholding_sales':"));
  assert.ok(tax.includes("case 'withholding_purchase':"));
  assert.ok(tax.includes("vatSection('فواتير المشتريات — ضريبة القيمة المضافة مدخلات',vatHeaders"));
  assert.ok(tax.includes("vatSection('فواتير المبيعات — ضريبة القيمة المضافة مخرجات',vatHeaders"));
  assert.ok(tax.includes("vatSection('سداد / تسوية ضريبة المخرجات',taxHeaders"));
  assert.ok(tax.includes("vatSection('رد / تسوية ضريبة المدخلات',taxHeaders"));
  assert.ok(tax.includes("vatSection('ملخص تقرير ضريبة القيمة المضافة',['البيان','القيمة بالجنيه'],summaryExcelRows)"));
  assert.ok(tax.includes("withholdingRows.filter(row=>row.category===category)"));
  assert.ok(tax.includes("additionRows.filter(row=>row.category===category)"));
});

test("custom configured tax types are exposed as selectable exports and classified by their tax account", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("taxCodeRows.filter(item=>item.accountCode&&String(item.taxType||'').trim())"));
  assert.ok(tax.includes("taxCodeRows.map(item=>String(item.taxType||'').toLowerCase())"));
  assert.ok(tax.includes("if(configured&&taxCode&&(!taxCode.accountCode||String(taxCode.accountCode)===accountCode)"));
  assert.ok(tax.includes("value:'other:'+type"));
  assert.ok(tax.includes("const type=String(taxExportType||'').startsWith('other:')"));
  assert.ok(tax.includes("appendTaxTypeSheet(type,list)"));
});


test("VAT credit notes are classified with their invoice type and displayed below matching invoice tables", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("document.type==='invoice'||document.type==='creditNote'"));
  assert.ok(tax.includes("const isCreditNote=Boolean(document&&document.type==='creditNote')"));
  assert.ok(tax.includes("document.type==='invoice'||isCreditNote"));
  assert.ok(tax.includes("categoryLabel:isCreditNote?(category==='purchase'?'إشعار دائن مشتريات':'إشعار دائن مبيعات')"));
  assert.ok(tax.includes("const salesVat=salesVatInvoices-salesCreditNoteVat"));
  assert.ok(tax.includes("const purchaseVat=purchaseVatInvoices-purchaseCreditNoteVat"));
  assert.ok(tax.includes("const salesCreditNoteVat=vatSalesCreditNoteRows.reduce"));
  assert.ok(tax.includes("const purchaseCreditNoteVat=vatPurchaseCreditNoteRows.reduce"));
  assert.ok(tax.includes("const vatAllSections=()=>["));
  const purchaseInvoiceIndex=tax.indexOf("فواتير المشتريات — ضريبة القيمة المضافة مدخلات");
  const purchaseCreditIndex=tax.indexOf("الإشعارات الدائنة — مشتريات",purchaseInvoiceIndex);
  const salesInvoiceIndex=tax.indexOf("فواتير المبيعات — ضريبة القيمة المضافة مخرجات",purchaseCreditIndex);
  const salesCreditIndex=tax.indexOf("الإشعارات الدائنة — مبيعات",salesInvoiceIndex);
  const summaryIndex=tax.indexOf("ملخص تقرير ضريبة القيمة المضافة",salesCreditIndex);
  assert.ok(purchaseInvoiceIndex>=0&&purchaseCreditIndex>purchaseInvoiceIndex);
  assert.ok(salesInvoiceIndex>purchaseCreditIndex&&salesCreditIndex>salesInvoiceIndex);
  assert.ok(summaryIndex>salesCreditIndex,"the VAT summary must follow both credit-note tables");
  assert.ok(tax.includes("const summaryExcelRows=["));
  assert.ok(tax.includes("خصم إشعارات دائنة المبيعات"));
  assert.ok(tax.includes("خصم إشعارات دائنة المشتريات"));
  assert.ok(tax.includes("panel('الإشعارات الدائنة — مشتريات'"));
  assert.ok(tax.includes("panel('الإشعارات الدائنة — مبيعات'"));
  assert.ok(tax.indexOf("panel('ملخص موقف ضريبة القيمة المضافة'")>tax.indexOf("panel('دليل الأكواد الضريبية'"),"the on-screen VAT summary should be after the tax details");
});

test("input-only and output-only VAT exports also include the matching credit-note table below invoices", () => {
  const taxStart = source.indexOf("const loadTaxReport=async()=>");
  const taxEnd = source.indexOf("const accountChildren=new Map();", taxStart);
  const tax = source.slice(taxStart, taxEnd);
  assert.ok(tax.includes("case 'vat_input':"));
  assert.ok(tax.includes("vatRowsForExcel(vatPurchaseCreditNoteRows),vatExcelTotalsRow(vatPurchaseCreditNoteRows)"));
  assert.ok(tax.includes("case 'vat_output':"));
  assert.ok(tax.includes("vatRowsForExcel(vatSalesCreditNoteRows),vatExcelTotalsRow(vatSalesCreditNoteRows)"));
});

test("dated finance tables show independent from/to date filters on every screen and apply them to the row date column", () => {
  assert.ok(source.includes("const [screenDateFilters,setScreenDateFilters]=React.useState({})"));
  assert.ok(source.includes("const screenDateFilter=screenDateFilters[tab]||{from:'',to:''}"));
  assert.ok(source.includes("const dateColumnIndex=(headers||[]).findIndex"));
  assert.ok(source.includes("field('من تاريخ',screenDateFilter.from"));
  assert.ok(source.includes("field('إلى تاريخ',screenDateFilter.to"));
  assert.ok(source.includes("tableDateForRow(row,dateColumnIndex)"));
  assert.ok(source.includes("rowDate<screenDateFilter.from"));
  assert.ok(source.includes("rowDate>screenDateFilter.to"));
  assert.ok(source.includes("مسح فترة التاريخ"));
});


test("stock issue creates editable review journal, traces project suppliers and updates inventory only on approval", () => {
  assert.match(apiSource, /action==="submitStockIssue"/);
  assert.match(apiSource, /sourceType:"stockIssue"/);
  assert.match(apiSource, /stockIssueChange/);
  assert.match(apiSource, /if\(doc\.stockIssueChange\)/);
  assert.match(apiSource, /approve_stock_issue/);
  assert.match(source, /const submitStockIssue=async/);
  assert.match(source, /أمر صرف مخزني/);
  assert.match(source, /إرفاق مستندات الصرف/);
  assert.match(source, /بيان الصرف المخزني المرتبط بالقيد/);
  assert.match(source, /openStockIssueDetails/);
  assert.match(apiSource, /sourcePurchaseInvoiceId/);
  assert.match(apiSource, /type:isStockIssue\?\(isLinkedSalesCogs\?"sales_cogs":"stock_issue"\)/);
});

test("account statements select only chart accounts in tree order and export the same general-ledger movement detail", () => {
  const statement = source.slice(source.indexOf("const renderPartyStatements = function() {"), source.indexOf("const renderPartnerCurrent=()=>{"));
  assert.match(statement, /const accountTreeOptions=/);
  assert.match(statement, /appendAccountTree/);
  assert.match(statement, /select\("نوع كشف الحساب",selectedCode/);
  assert.match(statement, /partyStatement\.type==="account"/);
  assert.match(statement, /const movementTableRows=movementRows\.map/);
  assert.match(statement, /الرصيد الافتتاحي/);
  assert.match(statement, /الرصيد الختامي/);
  assert.match(statement, /book_append_sheet\(workbook,sheet,"كشف الحساب"\)/);
  assert.match(statement, /line\.partyName/);
  assert.match(statement, /statementAttachmentAction\(line\)/);
  assert.doesNotMatch(statement, /typeOptions/);
  assert.doesNotMatch(statement, /accountAnalyticSummaryRows/);
});


test("sales invoice COGS is a separate linked journal with mandatory item cost selections and grouped inventory balances", () => {
  assert.match(apiSource, /sourceType:"salesInvoiceCogs"/);
  assert.match(apiSource, /updates\["documents\/"\+doc\.id\+"\/cogsJournalId"\]=cogsId/);
  assert.match(apiSource, /updates\["journals\/"\+j\.id\+"\/relatedJournalId"\]=cogsId/);
  assert.match(apiSource, /next\.cogsLines=await Promise\.all\(requestedCogsLines\.map\(async/);
  assert.match(apiSource, /يجب تحديد تكلفة ومصدر الصرف لكل بند مخزني في فاتورة المبيعات/);
  assert.match(apiSource, /const invoiceStockGroups=new Map\(\)/);
  assert.match(apiSource, /costOfGoodsSoldJournalId:cogsJournal&&cogsJournal\.id/);
  assert.match(apiSource, /salesInvoiceCogsReversal/);
  assert.match(source, /const openSalesCogsModal=async invoice/);
  assert.match(source, /await openSalesCogsModal\(selected\)/);
  assert.match(source, /cogsLines:selected\.cogsLines/);
  assert.match(source, /تحديد بنود المخزون وتكلفتها/);
});

test("direct COGS account on a sales invoice bypasses stock selection and inventory COGS rows", () => {
  assert.match(apiSource,/function isDirectSalesCogsAccount\(accountCode,chart\)/);
  assert.match(apiSource,/directCostOfSales:true/);
  assert.match(apiSource,/const requestedCogsLines=body\.cogsLines\.filter/);
  assert.match(apiSource,/const accountType=String\(account\.type\|\|""\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(source,/const accountType=String\(account\.type\|\|""\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(source,/const isDirectSalesCogsAccountCode=/);
  assert.match(source,/const isDirectSalesCogsLine=/);
  assert.match(source,/stock=line\.kind==="stock"&&!isDirectSalesCogsLine\(line,index,overrides\)/);
  assert.match(source,/requiredSalesStockLines=/);
  assert.match(source,/!isDirectSalesCogsLine\(row\.line,row\.index,invoice\.journalLineOverrides\)/);
});

test("manual sales journals are dependent on linked stock issue COGS and can drill to the sales and supplier journals", () => {
  assert.match(apiSource, /const isManualSalesJournal=/);
  assert.match(apiSource, /linkedCogs\.sourceType!=="stockIssue"/);
  assert.match(apiSource, /sourceSalesJournalId:sourceSalesJournalId/);
  assert.match(apiSource, /relatedCogsJournalId/);
  assert.match(apiSource, /يجب اعتماد قيد المبيعات المرتبط أولًا/);
  assert.match(source, /const openStockIssueFromSalesJournal=async salesJournal/);
  assert.match(source, /فتح قيد المبيعات/);
  assert.match(source, /فتح طلب تكلفة المبيعات/);
  assert.match(source, /stockIssueDetail\.stockIssueChange\.sourceSalesJournalId/);
});

test("inventory work is unified into one warehouse screen with stock issue, grouped balances and movement history", () => {
  assert.match(source, /const renderInventory=\(\)=>\{/);
  assert.match(source, /const getInventoryIssueRows=\(\)=>\{/);
  const issueRowsStart=source.indexOf("const getInventoryIssueRows=()=>{");
  const issueRowsEnd=source.indexOf("const openStockIssueBulkForm=",issueRowsStart);
  const issueRowsHelper=source.slice(issueRowsStart,issueRowsEnd);
  assert.match(issueRowsHelper, /Object\.entries\(balanceTree\)/);
  assert.match(issueRowsHelper, /activeMovementKeys\.has\(key\)/);
  assert.match(issueRowsHelper, /balanceOnly:true/);
  assert.match(source, /getInventoryIssueRows\(\)\.filter\(row=>selected\.has\(String\(row\.id\)\)/);
  assert.match(source, /رصيد قائم بدون سجل حركة/);
  assert.match(source, /رصيد بدون حركة مسجلة/);
  assert.match(source, /!item\.balanceOnly\?button\("تعديل"/);
  assert.match(source, /!item\.balanceOnly\?button\("حذف"/);
  assert.match(source, /const stockIssuePanel=panel\("الصرف المخزني"/);
  assert.match(source, /＋ أمر صرف مخزني جديد/);
  assert.match(source, /const stockIssueRows=stockIssueRecords\.map/);
  assert.match(source, /const stockIssueEmptyRows=\[h\("tr",\{key:"empty-stock-issue-list"\},h\("td",\{colSpan:9/);
  const inventoryStart=source.indexOf("const renderInventory=()=>{");
  const inventoryEnd=source.indexOf("const masterPermissionModule=",inventoryStart);
  const inventoryScreen=source.slice(inventoryStart,inventoryEnd);
  assert.doesNotMatch(inventoryScreen, /emptyRows\(/);
  assert.match(source, /إجمالي المخزون حسب المجموعة والمخزن/);
  assert.match(source, /سجل حركة المخزن/);
  assert.match(source, /الأرصدة الحالية بالمخازن/);
  assert.match(source, /if\(tab==='inventory'\|\|tab==='inventoryMovements'\)content=renderInventory\(\)/);
  assert.doesNotMatch(source, /const renderInventoryMovements=/);
  assert.doesNotMatch(source, /\['inventoryMovements','حركة المخزن'/);
});


test("stock issue save closes the form and opens one journal editor before background refresh",()=>{
  const open=source.indexOf('const openJournalModal=doc=>{');
  const submit=source.indexOf('const submitStockIssue=async(formOverride)=>{');
  const submitEnd=source.indexOf('const submitStockIssueDraft=async',submit);
  const journalStart=source.indexOf("const renderJournal = function()");
  const journalEnd=source.indexOf("const renderInvoices = function()",journalStart);
  assert.ok(open>=0&&submit>=0&&submitEnd>submit&&journalStart>=0&&journalEnd>journalStart);
  assert.match(source.slice(open,open+220),/setTab\("journal"\)/);
  const flow=source.slice(submit,submitEnd);
  assert.ok(flow.indexOf('setStockIssueModal(null)')<flow.indexOf('openJournalModal(savedJournal)'));
  assert.match(flow,/const savedJournal=result\.item\|\|\(await api\("\?resource=document&id="\+encodeURIComponent\(result\.id\)\)\)\.item/);
  assert.ok(flow.indexOf('openJournalModal(savedJournal)')<flow.indexOf('void Promise.allSettled([refresh(),loadInventoryMovements()])'));
  assert.doesNotMatch(flow,/await Promise\.allSettled\(\[refresh\(\),loadInventoryMovements\(\)\]\)/);
  assert.match(flow,/تم حفظ إذن الصرف والقيد كمسودة رقم/);
  const journal=source.slice(journalStart,journalEnd);
  assert.match(journal,/const modal=journalModal&&journalModalDraft&&!\(journalModalDraft\.type==="journal"&&journalModalDraft\.sourceType==="stockIssue"&&journalModalDraft\.status==="draft"\)/);
  assert.match(journal,/renderReviewJournalEditor\(\)/);
  assert.ok(source.includes('!(stockIssueDraft&&(tab==="inventory"||tab==="journal"))'));
});

test("finance module cache version is synchronized between the loader and module",()=>{
  const loader=indexHtml.match(/const FINANCE_MODULE_BUILD='([^']+)'/);
  const moduleVersion=source.match(/window\.PEST_FINANCE_MODULE_VERSION="([^"]+)"/);
  assert.ok(loader&&moduleVersion,"both finance module cache version declarations must exist");
  assert.equal(loader[1],moduleVersion[1],"the loader must request the exact module build being served");
  assert.equal(loader[1],"20261231-cheque-result-hover-tip-v4");
});

test("bulk stock issue button ignores the React click event and submits the selected issue form",()=>{
  const submit=source.indexOf('const submitStockIssue=async(formOverride)=>{');
  const submitEnd=source.indexOf('const submitStockIssueDraft=async',submit);
  const modal=source.indexOf('const issueModal=stockIssueModal?h("div"');
  const modalEnd=source.indexOf('const stockIssueRecords=',modal);
  assert.ok(submit>=0&&submitEnd>submit&&modal>=0&&modalEnd>modal);
  const flow=source.slice(submit,submitEnd);
  assert.match(flow,/const form=formOverride&&Array\.isArray\(formOverride\.lines\)\?formOverride:stockIssueModal/);
  assert.match(flow,/if\(!form\|\|!Array\.isArray\(form\.lines\)\|\|busy\)return/);
  const issueModal=source.slice(modal,modalEnd);
  assert.match(issueModal,/stockIssueModal\.sourceSalesJournalId\|\|stockIssueModal\.bulkMode\|\|stockIssueModal\.directJournal\?\(\)=>void submitStockIssue\(stockIssueModal\.directJournal\?Object\.assign\(\{\},stockIssueModal,\{openJournalAfterCreate:true\}\):undefined\):saveStockIssueBasketLines/);
  assert.doesNotMatch(issueModal,/stockIssueModal\.sourceSalesJournalId\|\|stockIssueModal\.bulkMode\?submitStockIssue:saveStockIssueBasketLines/);
});

test("inventory movement report keeps the three actions inline and uses compact single-line rows",()=>{
  const start=source.indexOf("const renderInventory=()=>{");
  const end=source.indexOf("const masterPermissionModule=",start);
  assert.ok(start>=0&&end>start);
  const inventory=source.slice(start,end);
  assert.match(inventory,/flex flex-nowrap items-center gap-1 whitespace-nowrap/);
  assert.match(inventory,/movementRows,undefined,\{compact:true\}/);
  assert.match(inventory,/max-w-\[150px\] truncate/);
  assert.match(inventory,/button\("صرف",[\s\S]*?,true\):null/);
  assert.match(source,/const button=\(label,fn,kind,disabled,compact\)=>/);
});

test("stock movement issue action collects multiple items into a saved draft with an editable journal",()=>{
  assert.match(source,/button\("صرف",\(\)=>openStockIssueForm\(item\)/);
  assert.match(source, /selectedInventoryMovementIds/);
  assert.match(source, /const openJournalModal=doc=>\{[\s\S]{0,180}setTab\("journal"\);/);
  assert.match(source, /sticky bottom-0 z-20/);
  assert.match(source, /حفظ الإذن وفتح قيد اليومية/);
  assert.match(source, /لم يُحفظ إذن الصرف أو قيد اليومية بعد/);
  assert.match(source, /const openStockIssueBulkForm=/);
  assert.match(source, /button\("تحديد الكل",selectAllInventoryMovements/);
  assert.match(source, /button\("صرف المحدد",openStockIssueBulkForm/);
  assert.match(source, /الكمية المتاحة بالمخزن/);
  assert.match(source, /stockIssueModalStockError/);
  assert.match(source, /stockIssueDraftEditable/);
  assert.match(source, /حفظ الإذن وفتح قيد اليومية/);

  assert.match(source,/إذن صرف قيد التجهيز/);
  assert.match(source,/حفظ إذن الصرف والقيد/);
  assert.match(source,/تعديل قيد اليومية/);
  assert.match(source,/ترحيل للمراجعة/);
  assert.match(source,/const stockIssueJournalRows=/);
  assert.match(source,/قيد اليومية المرتبط بإذن الصرف/);
  assert.match(source,/costCenterCode/);
  assert.match(apiSource,/if\(action==="submitStockIssueDraft"\)/);
  assert.match(apiSource,/document\&\&document\.sourceType==="stockIssue"\?"inventory"/);
  assert.match(apiSource,/const allowed=\["invoices","journal","cash","bank","inventory"\]/);
  assert.match(apiSource,/saveAsDraft\?"draft":"pending_review"/);
  assert.match(apiSource,/stockIssueDraft\?"draft":"pending_review"/);
});

test("stock issue server errors identify and highlight the exact item row",()=>{
  assert.match(source,/const stockIssueErrorItemCode=/);
  assert.match(source,/rowHasStockError/);
  assert.match(source,/الصنف محل المشكلة/);
  assert.match(source,/scrollIntoView/);
  const modal=source.slice(source.indexOf('const issueModal=stockIssueModal?h("div"'),source.indexOf("const stockIssueRecords="));
  assert.match(modal,/كود الصنف: /);
  assert.match(modal,/bg-rose-100/);
});

test("stock issue modal shows server-side permission and API errors instead of hiding them behind the open dialog",()=>{
  const modal=source.indexOf('const issueModal=stockIssueModal?h("div"');
  const modalEnd=source.indexOf('const stockIssueRecords=',modal);
  assert.ok(modal>=0&&modalEnd>modal);
  const issueModal=source.slice(modal,modalEnd);
  assert.match(issueModal,/error\?h\("div",\{role:"alert"/);
  assert.match(issueModal,/تعذر حفظ إذن الصرف: /);
  assert.match(issueModal,/notice\?h\("p",\{role:"status"/);
  assert.match(source,/const stockIssueCanSubmit=Boolean\(stockIssueModal&&\(stockIssueModal\.sourceSalesJournalId\?\(canFinance\("inventory","add"\)\|\|canFinance\("review","edit"\)\):canFinance\("inventory","add"\)\)\)/);
  assert.match(issueModal,/\|\|!stockIssueCanSubmit\)\)/);
  assert.match(issueModal,/financial_inventory\.add/);
});


test("current warehouse balances create an editable COGS stock issue journal",()=>{
  const inventoryStart=source.indexOf("const renderInventory=()=>{");
  const inventoryEnd=source.indexOf("const masterPermissionModule=",inventoryStart);
  const inventoryScreen=source.slice(inventoryStart,inventoryEnd);
  assert.match(inventoryScreen,/button\("صرف \/ قيد يومية",\(\)=>openStockIssueForm\(\{itemCode,warehouseCode\},\{balanceAction:true,directJournal:true,scope:"internal",expenseAccountCode:"5100",openJournalAfterCreate:true/);
  const openerStart=source.indexOf("const openStockIssueForm=");
  const openerEnd=source.indexOf("const updateStockIssueLine=",openerStart);
  const opener=source.slice(openerStart,openerEnd);
  assert.match(opener,/const basket=settings\.balanceAction\?null:stockIssueBasket/);
  assert.match(opener,/Object\.assign\(\{\},base,settings,\{lines\}\)/);
  assert.match(source,/stockIssueModal\.directJournal\?h\("p"/);
  assert.match(source,/مدين 5100 تكلفة البضاعة المباعة، ودائن 1300 المخزون/);
  assert.match(source,/stockIssueModal\.directJournal\?"حفظ الإذن وفتح قيد اليومية"/);
  assert.match(source,/filesToUpload=form\.balanceAction\?\[\]:stockIssueFiles\.slice\(\)/);
  assert.match(source,/if\(!form\.balanceAction\)\{setStockIssueBasket\(null\);setStockIssueFiles\(\[\]\);\}/);
  assert.match(source,/const clearInventoryBalance=async\(itemCode,warehouseCode\)=>\{[\s\S]*?mode:"setBalance"[,\s\S]*?quantity:"0",value:"0"/);
});

test("balance sheet liability and equity subtotals use the credit side", () => {
  assert.match(source, /const totalRow=\(label,net,emphasis,side\)=>\{/);
  assert.match(source, /totalRow\('إجمالي الالتزامات',liabilities,true,'credit'\)/);
  assert.match(source, /totalRow\('إجمالي حقوق الملكية',equity,true,'credit'\)/);
  assert.match(source, /totalRow\('إجمالي الالتزامات وحقوق الملكية',liabilities\+equity,true,'credit'\)/);
  assert.match(source, /totalRow\('إجمالي الأصول',assets,true\)/);
});

test("the CRM customer carries a finance client code without writing to the finance master", () => {
  assert.match(crmSource, /financeClientCode/);
  assert.match(crmSource, /db\.ref\('clients'\)\.once\('value'\)/);
  assert.ok(!/db\.ref\('clients'\)\.(set|update|push|remove)\(/.test(crmSource), "the CRM never writes finance clients");
  assert.ok(!/db\.ref\('parties'\)\.(set|update|push|remove)\(/.test(crmSource), "the CRM never writes finance parties");
});

test("the company tax registration number comes from company settings, not a fixed literal", () => {
  assert.match(source, /window\.PEST_COMPANY_TAX_REGISTRATION_NUMBER/);
  assert.match(source, /DEFAULT_COMPANY_TAX_REGISTRATION_NUMBER='589845268'/);
  assert.match(indexHtml, /window\.PEST_COMPANY_TAX_REGISTRATION_NUMBER=String\(value\.taxNumber/);
});


test("settlement workspace reconciles customer and supplier invoices with posted unallocated payments",()=>{
  const start=source.indexOf("const renderSettlementBalances=()=>");
  const end=source.indexOf("const renderPartyStatements = function()",start);
  const screen=source.slice(start,end);
  assert.ok(start>=0&&end>start,"the settlement workspace must exist");
  assert.match(source,/settlement:"partyStatements"/);
  assert.match(source,/\['settlement','سداد وأرصدة','Payments & Balances'\]/);
  assert.match(source,/if\(tab==='settlement'\)content=renderSettlementBalances\(\)/);
  assert.match(screen,/الفواتير/);
  assert.match(screen,/السدادات \/ التحصيلات غير الموزعة/);
  assert.match(screen,/مطابقة الفاتورة بالسداد/);
  assert.match(screen,/سجل المطابقات المنفذة/);
  assert.match(screen,/اقتراحات مراجعة القيود المحتمل توجيهها بصورة خاطئة/);
  assert.match(screen,/action:"allocateSettlement"/);
  assert.match(screen,/action:"reverseSettlementAllocation"/);
  assert.match(screen,/openStatementJournal\(item\.journalId\)/);
  assert.match(screen,/فتح القيد للتصحيح/);
  assert.match(screen,/prepareInvoiceCash/);
  assert.match(screen,/partyInvoiceOptions\(type,partyId,true\)/);
  assert.match(source,/const activeSettlementAllocations=settlementAllocations\.filter\(item=>/);
  assert.match(source,/activeSettlementAllocations\.filter\(item=>String\(item\.invoiceId\|\|""\)/);
  assert.match(source,/directPaid=invoiceRows\.reduce\(\(sum,item\)=>sum\+n\(item\.paidAmount\|\|0\)\+n\(item\._allocatedAmount\|\|0\)/);
  assert.match(source,/setSettlementAllocations\(rows\(b\.settlementAllocations\|\|\{\}\)\)/);
});


test("settlement balances show full party contact and invoice details and reconcile the sales invoice register",()=>{
  const start=source.indexOf("const renderSettlementBalances=()=>");
  const end=source.indexOf("const renderPartyStatements = function()",start);
  const screen=source.slice(start,end);
  assert.ok(start>=0&&end>start);
  for(const label of ["الرقم الضريبي","الهاتف","البريد الإلكتروني","إجمالي الفواتير","المسدد","إشعارات دائنة / مرتجعات","رصيد الأستاذ","فرق المطابقة"]) assert.ok(screen.includes(label),"party summary should show "+label);
  assert.match(screen,/الفواتير/);
  assert.match(screen,/السدادات \/ التحصيلات غير الموزعة/);
  assert.match(screen,/مطابقة الفاتورة بالسداد/);
  const registerStart=source.indexOf("const invoiceRegisterPanel=()=>");
  const registerEnd=source.indexOf("const reportsReconciliationStrip=",registerStart);
  const register=source.slice(registerStart,registerEnd);
  assert.match(register,/manualAllocatedForInvoice/);
  assert.match(register,/paid\+manualAllocated/);
  assert.match(register,/n\(doc\.creditedTotal\|\|0\)-manualAllocatedForInvoice\(doc\.id\)/);
});

test("settlement party detail replaces the register and offers a return action",()=>{
  const start=source.indexOf("const renderSettlementBalances=()=>");
  const end=source.indexOf("const renderPartyStatements = function()",start);
  const screen=source.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.match(screen,/selectedParty\?null:panel\("سداد وأرصدة العملاء والموردين"/);
  assert.match(screen,/button\("العودة للسجل"/);
  assert.match(screen,/setSettlementPartyId\(""/);
  assert.match(screen,/panel\("تسوية الطرف: "\+selectedParty\.partyName/);
});

test("prepared invoice settlement can be canceled without creating a cash document and restores the prior cash form",()=>{
  assert.match(source,/\[settlementCashBackup,setSettlementCashBackup\]/);
  assert.match(source,/setSettlementCashBackup\(\{cash:Object\.assign\(\{\},cash\),cashFiles:\[\.\.\.\(cashFiles\|\|\[\]\)\]\}\)/);
  assert.match(source,/const cancelPreparedInvoiceCash=\(\)=>\{/);
  assert.match(source,/setCash\(Object\.assign\(\{\},backup\.cash\|\|\{\}\)\)/);
  assert.match(source,/setCashFiles\(Array\.isArray\(backup\.cashFiles\)\?backup\.cashFiles:\[\]\)/);
  assert.match(source,/setTab\("settlement"\);setError\(""/);
  assert.match(source,/لم يتم إنشاء سند أو قيد/);
  const cashStart=source.indexOf("const renderCash=()=>{");
  const cashEnd=source.indexOf("const renderBank=()=>{",cashStart);
  const cashScreen=source.slice(cashStart,cashEnd);
  assert.match(cashScreen,/settlementCashBackup\?button\("إلغاء تجهيز السداد",cancelPreparedInvoiceCash/);
  assert.match(source,/setSettlementCashBackup\(null\);\s*await refresh\(\)/);
});

test("chart of accounts directory displays every coded level with parent and hierarchy information", () => {
  const masterView = source.slice(source.indexOf("const renderMasters="), source.indexOf("const renderTax="));
  assert.match(source, /const accountHierarchyPathForCode=/);
  assert.match(source, /const accountParentOptions=/);
  assert.match(source, /const buildAccountDirectoryRows=/);
  assert.match(masterView, /activeMasterViewKind==="chartOfAccounts"\?buildAccountDirectoryRows\(\):data/);
  assert.match(masterView, /x\._treeDepth/);
  assert.match(masterView, /x\._treePath/);
  assert.match(masterView, /x\.parentCode/);
  assert.match(masterView, /إجمالي الحسابات المسجلة/);
  assert.match(masterView, /عرض كل الحسابات/);
  assert.match(source, /accountParentOptions\(quickAddOriginalCode\)/);
  assert.match(source, /accountParentOptions\(masterForm\.originalCode\|\|''\)/);
});

test("saving or editing master accounts verifies the bootstrap readback before closing the editor", () => {
  const save = source.slice(source.indexOf("const saveQuickAdd=async()=>"), source.indexOf("const area=(label,value,onChange)=>"));
  assert.match(save, /const latest=await api\('\?resource=bootstrap'\)/);
  assert.match(save, /const registryKey=kind/);
  assert.match(save, /const persisted=registry&&registry\[item\.code\]/);
  assert.match(save, /لم يظهر في دليل البيانات بعد إعادة القراءة/);
  assert.match(save, /savedItem=Object\.assign\(\{\},persisted,result\.item\)/);
  assert.match(save, /setMaster\(old=>Object\.assign\(\{\},old,latest/);
  assert.doesNotMatch(save, /await refresh\(\);/);
});
test("stock issue journals display their source purchase invoices, supplier details and purchase journals",()=>{
  assert.match(apiSource,/function inventoryPurchaseTrace/);
  assert.match(apiSource,/sourceDetails=\{kind:"stockIssue"/);
  assert.match(apiSource,/allocateInventoryPurchaseLots\(inventoryTrace\.remainingLots/);
  assert.match(source,/const stockIssueSourceSection=source\.kind==='stockIssue'/);
  assert.match(source,/statementJournal\.sourceDetails&&statementJournal\.sourceDetails\.kind==="stockIssue"/);
  assert.match(source,/sourcePurchaseJournalNumber/);
  assert.match(source,/supplierTaxRegistrationNumber/);
  assert.match(source,/فتح قيد الشراء/);
  assert.match(source,/فتح فاتورة المورد/);
});


test("inventory adjustment reversals stay linked to warehouse movements and manual 1300 journals are blocked", () => {
  assert.match(source, /repairReversedInventoryAdjustmentMovement/);
  assert.match(source, /فحص قيود عكس تسوية المخزون/);
  assert.match(apiSource, /inventoryAdjustmentReversalPlan/);
  assert.match(apiSource, /لا يجوز تسجيل حركة على حساب المخزون 1300/);
  assert.match(apiSource, /دون حركة مخزنية مرتبطة/);
});


test("journal details and inventory movement rows expose linked navigation in both directions", () => {
  assert.match(source, /const inventoryMovementJournalIds=/);
  assert.match(source, /const journalInventoryMovementsFor=/);
  assert.match(source, /const openInventoryLinkedJournal=async journalId=>/);
  assert.match(source, /const canOpenInventoryLinkedJournal=\(\)=>/);
  assert.match(source, /حركات المخزن المرتبطة بالقيد/);
  assert.match(source, /فتح حركة المخزن/);
  assert.match(source, /openInventoryLinkedJournal\(journalId\)/);
  assert.match(source, /mode:"viewMovement"/);
  assert.match(source, /تفاصيل حركة المخزن/);
  assert.match(source, /inventoryMovementsLoaded/);
});

test("inventory reconciliation always explains when reversal repair candidates are absent",()=>{
  assert.match(source,/panel\("فحص قيود عكس تسوية المخزون"/);
  assert.match(source,/لم يرصد الفحص حاليًا حركة تسوية نشطة مرتبطة بطلب عكس يمكن تشخيصه/);
  assert.match(source,/لا يتاح زر المزامنة إلا بعد اجتياز التحقق/);
});


test("financial statements use visible full-height tables and the shared selected-theme stylesheet", () => {
  const tableStart = source.indexOf("const table=(headers,data,scrollStyle,options)=>{");
  const tableEnd = source.indexOf("const statementTableOptions=", tableStart);
  const tableRenderer = source.slice(tableStart, tableEnd);
  assert.match(tableRenderer, /options&&options\.fullHeight\?\{maxHeight:'none'/);
  assert.match(tableRenderer, /options&&options\.statementStyle\?' pest-statement-table'/);
  assert.match(tableRenderer, /options&&options\.fullHeight\?' pest-statement-table-wrap'/);
  assert.match(source, /const statementTableOptions=\{statementStyle:true,fullHeight:true\}/);

  assert.match(source, /tableRows,null,statementTableOptions/);
  assert.match(source, /trialBalanceGrandTotalRow\]\),null,statementTableOptions/);
  assert.match(source, /cashFlowCategoryRows,null,statementTableOptions/);
  assert.match(source, /cashFlowReconciliationRows,null,statementTableOptions/);

  assert.match(themeCss, /\.pest-finance-table\.pest-statement-table thead th/);
  assert.match(themeCss, /background:linear-gradient\(115deg,var\(--brand-hover/);
  assert.match(themeCss, /font-size:14px!important/);
  assert.match(themeCss, /border-bottom:4px double var\(--brand-hover/);
  assert.match(themeCss, /pest-statement-subtotal>td/);
  assert.match(themeCss, /pest-statement-total>td/);
});


test("income statement keeps net income in a dedicated always-visible table footer", () => {
  const incomeStart = source.indexOf("const incomeStatementContent=()=>");
  const incomeEnd = source.indexOf("const invoicePostingReconciliationPanel", incomeStart);
  const income = source.slice(incomeStart, incomeEnd);
  assert.match(income, /const incomeNetIncomeRow=summaryRow\('صافي الدخل \(الربح \/ الخسارة\)',profit,true\)/);
  assert.match(income, /finalSummaryRow:incomeNetIncomeRow/);
  assert.match(income, /expandedByDefault:true/);
  const rowsStart=income.indexOf("const incomeRows=[");
  const rowsEnd=income.indexOf("\n  ];",rowsStart);
  const incomeRowsSource=income.slice(rowsStart,rowsEnd);
  assert.doesNotMatch(incomeRowsSource, /صافي الدخل/);

  const reportsStart = source.indexOf("const renderReports=()=>");
  const reportsEnd = source.indexOf("const accountAnalysisLabelForParty", reportsStart);
  const reports = source.slice(reportsStart, reportsEnd);
  assert.match(reports, /expandedByDefault:true/);

  const tableStart = source.indexOf("const table=(headers,data,scrollStyle,options)=>{");
  const tableEnd = source.indexOf("const statementTableOptions=", tableStart);
  const tableRenderer = source.slice(tableStart, tableEnd);
  assert.match(tableRenderer, /options&&options\.finalSummaryRow\?h\('tfoot',\{className:'pest-finance-table-summary'\},options\.finalSummaryRow\):null/);
  assert.match(tableRenderer, /options&&options\.fullHeight\?' pest-statement-table-wrap'/);

  const panelStart = source.indexOf("const panel=(title,sub,child,options)=>");
  const panelEnd = source.indexOf("const metric=", panelStart);
  const panelRenderer = source.slice(panelStart, panelEnd);
  assert.match(panelRenderer, /expandedByDefault=Boolean\(options&&options\.expandedByDefault\)/);

  assert.match(themeCss, /pest-finance-table-wrap\.pest-statement-table-wrap/);
  assert.match(themeCss, /max-height:none!important/);
  assert.match(themeCss, /overflow:visible!important/);
  assert.match(themeCss, /pest-finance-table\.pest-statement-table thead th/);
  assert.match(themeCss, /background:linear-gradient\(115deg,var\(--brand-hover/);
  assert.match(themeCss, /pest-statement-subtotal>td/);
  assert.match(themeCss, /border-bottom:4px double var\(--brand-hover/);
  assert.match(themeCss, /tfoot\.pest-finance-table-summary tr\.pest-statement-final-total>td/);
});


test("spreadsheet selection column keeps financial statement footer cells aligned", () => {
  const selectorStart = indexHtml.indexOf("const ensureSelectionColumn=state=>{");
  const selectorEnd = indexHtml.indexOf("const getValue=", selectorStart);
  const selector = indexHtml.slice(selectorStart, selectorEnd);
  assert.match(selector, /table\.tFoot&&table\.tFoot\.rows\.length/);
  assert.match(selector, /pest-grid-select-footer-spacer/);
  assert.match(selector, /row\.insertBefore\(td,row\.firstChild\)/);
  assert.match(indexHtml, /if\(!newTable&&!newHeaders&&!newData\)\{ensureSelectionColumn\(state\);return;\}/);
  assert.match(themeCss, /td\.pest-grid-select-footer-spacer/);
  assert.match(themeCss, /writing-mode:horizontal-tb!important/);
  assert.match(themeCss, /direction:rtl!important/);
  assert.match(themeCss, /direction:ltr!important/);
});


test("opening balances provide a server-backed draft save and restore path",()=>{
 assert.match(source,/action:"saveOpeningBalancesDraft"/);
 assert.match(source,/\?resource=openingBalancesDraft/);
 assert.match(source,/حفظ كمسودة/);
 assert.match(source,/setOpeningBalanceValues\(draft\.values/);
 assert.match(apiSource,/if\(action==="saveOpeningBalancesDraft"\)/);
 assert.match(apiSource,/if\(res==="openingBalancesDraft"\)/);
});


test("equity balance sheet separates current-year profit and prevents posting to its computed chart account",()=>{
 assert.match(source,/isComputed!==true/,"calculated profit is excluded from ordinary posting account options");
 assert.match(apiSource,/a\.isComputed===true/,"the API rejects manual journals to calculated profit");
 assert.match(source,/const currentYearNetIncome=/);
 assert.match(source,/current-year-profit-3400/);
 assert.match(source,/prior-unclosed-earnings/);
 assert.match(source,/!account\.isComputed/,"the calculated account is not offered as a retained earnings destination");
 assert.match(apiSource,/رأس المال المصدر والمدفوع/);
 assert.match(source,/3900 —/);
});


test("opening balances screen captures item-level inventory opening stock in the same journal and keeps 1300 out of generic account rows",()=>{
  assert.match(source,/posting\.filter\(account=>!\["3900","1300"\]\.includes\(String\(account\.code\)\)\)/);
  assert.match(source,/الأرصدة الافتتاحية للمخزون/);
  assert.match(source,/select\("الصنف"/);
  assert.match(source,/select\("المخزن"/);
  assert.match(source,/field\("الكمية"/);
  assert.match(source,/field\("القيمة الإجمالية"/);
  assert.match(source,/inventoryLines:openingInventoryRows/);
  assert.match(source,/setOpeningInventoryLines\(Array\.isArray\(draft\.inventoryLines\)/);
  assert.match(apiSource,/inventoryOpeningBalancesChange/);
  assert.match(apiSource,/inventoryOpeningBalancesReversal/);
  assert.match(apiSource,/if\(accountCode==="1300"\)throw new Error/);
});


test("due collections rows provide edit, delete and finish actions with an edit dialog",()=>{
  assert.match(source,/const saveDueEdit=async\(\)=>/);
  assert.match(source,/action:"updateDueCollection"/);
  assert.match(source,/action:"deleteDueCollection"/);
  assert.match(source,/action:"settleDueCollection"/);
  assert.match(source,/button\("تعديل",\(\)=>openDueEdit\(item\)/);
  assert.match(source,/button\("حذف",\(\)=>void deleteDue\(item\)/);
  assert.match(source,/button\(rowBusy\?"جارٍ الإنشاء\.\.\."\s*:\s*deleted\?"إعادة الإنهاء":"انتهاء"/);
  assert.match(source,/field\("تاريخ الاستحقاق"/);
  assert.match(source,/field\("البيان"/);
  assert.match(source,/const columns=\["تاريخ الاستحقاق".*?"الإجراءات"\]/);
  assert.match(apiSource,/dueCollectionSourceKey/);
  assert.match(apiSource,/status:"completed",completedAt:now/);
  assert.match(apiSource,/dueCollectionActions/);
});




test("cheque matching is visible in manual journals and bank spreadsheet review",()=>{
  assert.ok(source.includes('action:"lookupChequeMatch"'),"manual journal entry requests a live server-side cheque match");
  assert.ok(source.includes("journalChequeMatchLoading"));
  assert.ok(source.includes("const chequeMatchKey=String(index)+'|'+String(line.checkNumber||'').trim()"));
  assert.ok(source.includes("group-hover:block group-focus:block"));
  assert.ok(source.includes("عرض نتيجة فحص الشيك"));
  assert.ok(!source.includes("تم فحص الشيك '+String(line.checkNumber"));
  assert.ok(source.includes("checkJournalLineCheque=async index=>"));
  assert.ok(source.includes("counterpartAction"));
  assert.ok(source.includes("شيك|cheque|check"));
  assert.ok(source.includes('checkNumberCol=column(["checknumber","chequenumber","checkno"'));
  assert.ok(source.includes('row.checkNumber||"—"'));
  assert.ok(source.includes("selected.chequeMatch"));
  assert.ok(source.includes("حالة الحركة / المطابقة"));
  assert.ok(apiSource.includes("function normalizeChequeNumber("));
  assert.ok(apiSource.includes("function buildChequeMatchRegister("));
  assert.ok(apiSource.includes("chequeSettlementLinks/"));
  assert.ok(apiSource.includes("linkedChequeJournalId"));
  assert.ok(apiSource.includes("already_settled"));
});
