import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest } from "../financial-api.js";
import { isAllowedOrigin } from "../cloudflare/origin.js";

const database = {};
const adminPatchCalls = [];
const adminReadCalls = [];
const adminReadQueryCalls = [];
const segments = path => String(path || "").split("/").filter(Boolean);
function read(path) {
  return segments(path).reduce((value, key) => value && value[key] !== undefined ? value[key] : null, database);
}
function write(path, value) {
  const parts = segments(path);
  const key = parts.pop();
  let parent = database;
  for (const part of parts) {
    if (!parent[part] || typeof parent[part] !== "object") parent[part] = {};
    parent = parent[part];
  }
  if (value === null) delete parent[key];
  else parent[key] = value;
}
async function adminRead(path) { adminReadCalls.push(String(path||"")); return read(path); }
async function adminReadQuery(path, orderBy, equalTo) {
  adminReadQueryCalls.push({path:String(path||""),orderBy:String(orderBy||""),equalTo:String(equalTo||"")});
  const rows=read(path)||{};
  return Object.fromEntries(Object.entries(rows).filter(([,value])=>value&&String(value[orderBy]||"")===String(equalTo||"")));
}
async function adminPatch(updates) {
  adminPatchCalls.push(updates);
  for (const [path, value] of Object.entries(updates)) write(path, value);
  return true;
}
async function adminReadRoot(path) { return read(path); }
const adminPutRootCalls = [];
async function adminPutRoot(path, value) {
  adminPutRootCalls.push({ path, value });
  write(path, value);
  return true;
}
const adminPatchRootCalls = [];
async function adminPatchRoot(updates) {
  adminPatchRootCalls.push(updates);
  for (const [path, value] of Object.entries(updates)) {
    write(path.startsWith("financial/") ? path.slice("financial/".length) : path, value);
  }
  return true;
}
const adminPatchRootAtCalls = [];
async function adminPatchRootAt(path, updates) {
  adminPatchRootAtCalls.push({path, updates});
  for (const [key, value] of Object.entries(updates)) write(path + "/" + key, value);
  return true;
}
const profile = {uid:"test-admin",role:"admin",status:"active",fullName:"Finance Test"};
const claims = {sub:"test-admin"};
const env = {};
const hasPermission = () => true;
const requirePermission = () => true;
async function invoke(method, path, body, options = {}) {
  const requestProfile=options.profile||profile;
  const requestClaims=options.claims||claims;
  const requestHasPermission=options.hasPermission||hasPermission;
  const requestRequirePermission=options.requirePermission||requirePermission;
  return handleFinancialRequest({
    request:{method},
    url:new URL("https://example.test/finance" + (path || "")),
    body:body || {},
    claims:requestClaims,profile:requestProfile,env,
    hasPermission:requestHasPermission,requirePermission:requestRequirePermission,
    adminRead,adminReadQuery,adminPatch,adminReadRoot,adminPutRoot,adminPatchRoot,adminPatchRootAt
  });
}


test("CORS allows both supported app clients and rejects unrelated websites", () => {
  assert.equal(isAllowedOrigin("https://mhdiab90.github.io"), true);
  assert.equal(isAllowedOrigin("https://pest-platform.netlify.app"), true);
  assert.equal(isAllowedOrigin("https://pest-platform.ai-mhdiab90.workers.dev"), true);
  assert.equal(isAllowedOrigin("https://feature-mobile-push-performance-pest-platform.ai-mhdiab90.workers.dev"), true);
  assert.equal(isAllowedOrigin("capacitor://localhost"), true);
  assert.equal(isAllowedOrigin("https://localhost"), true);
  assert.equal(isAllowedOrigin("http://localhost:5173"), true);
  assert.equal(isAllowedOrigin("https://random-account.workers.dev"), false);
  assert.equal(isAllowedOrigin("https://attacker.example"), false);
  assert.equal(isAllowedOrigin(""), false);
});

test("PDF page text is sent through invoice extraction and preserves suggested expense codes", async () => {
  env.AI={run:async(_model,request)=>{
    const prompt=request.messages[0].content.map(part=>part.text||"").join(" ");
    assert.match(prompt,/page 2 of 3/i);
    assert.match(prompt,/6503/);
    return {response:JSON.stringify({type:"purchase",number:"PDF-001",items:[{description:"إصلاح تكييف",quantity:1,unitPrice:900,kind:"service",suggestedExpenseCode:"6503"}]})};
  }};
  const result=await invoke("POST","",{
    action:"ocrText",text:"Invoice page text: supplier, HVAC maintenance, total 900",
    pageNumber:2,totalPages:3,expenseAccounts:[{code:"6503",name:"صيانة الكهرباء والتكييف"}]
  });
  assert.equal(result.needsHumanReview,true);
  assert.equal(result.pageNumber,2);
  assert.equal(result.extracted.items[0].suggestedExpenseCode,"6503");
  delete env.AI;
});

test("invoice number uses only the numeric token beside Internal ID, not the ETA document ID", async () => {
  const pdfText = ["Invoice","ID: HPQ0GXW34P4KXH0S2FJFJ77M10 Proforma Invoice Number:","PO Reference:","Internal ID: 13672","Signed By: Egypt Laptop"].join(String.fromCharCode(10));
  env.AI = {run:async(_model,request)=>{
    const prompt=request.messages[0].content.map(part=>part.text||"").join(" ");
    assert.match(prompt,/Internal id/i);
    assert.match(prompt,/first contiguous numeric digit sequence immediately to the right/i);
    assert.match(prompt,/Return digits only/i);
    return {response:JSON.stringify({type:"purchase",number:"HPQ0GXW34P4KXH0S2FJFJ77M10",items:[]})};
  }};
  const fromPdf = await invoke("POST","",{action:"ocrText",text:pdfText,pageNumber:1,totalPages:1});
  assert.equal(fromPdf.extracted.number,"13672","the printed Internal ID wins over the long ETA document ID and any model guess");

  env.AI.run=async(_model,request)=>{
    const prompt=request.messages[0].content.map(part=>part.text||"").join(" ");
    assert.match(prompt,/Internal id/i);
    assert.match(prompt,/Stop at the first non-digit/i);
    return {response:JSON.stringify({type:"purchase",internalIdValue:"13672 EXTRA COLUMN 999999",number:"HPQ0GXW34P4KXH0S2FJFJ77M10",items:[]})};
  };
  const fromImage=await invoke("POST","",{action:"ocr",image:"data:image/jpeg;base64,AAAA",pageNumber:1,totalPages:1});
  assert.equal(fromImage.extracted.number,"13672","image OCR keeps only the first digit sequence after Internal ID");
  delete env.AI;
});
test("Egyptian ETA invoice direction is determined by the company's tax registration number and party role", async () => {
  const supplierInvoiceText = "Invoice\nIssuer (From)\nTaxpayer Name : Egypt Laptop\nRegistration Number : #329566725\nRecipients (To)\nTaxpayer Name: الشركة\nRegistration Number : #589845268\nCode Name";
  env.AI = {run:async(_model,request)=>{
    const prompt=request.messages[0].content.map(part=>part.text||"").join(" ");
    assert.match(prompt,/589845268/);
    assert.match(prompt,/issuerName/);
    assert.match(prompt,/recipientTaxNumber/);
    return {response:JSON.stringify({type:"sales",partyName:"wrong party",taxNumber:"wrong",issuerName:"AI supplier",issuerTaxNumber:"111111111",recipientName:"AI recipient",recipientTaxNumber:"222222222"})};
  }};
  const purchase=await invoke("POST","",{action:"ocrText",text:supplierInvoiceText,pageNumber:1,totalPages:1});
  assert.equal(purchase.extracted.type,"purchase","company tax ID in Recipients(To) must force purchase direction");
  assert.equal(purchase.extracted.issuerName,"Egypt Laptop");
  assert.equal(purchase.extracted.issuerTaxNumber,"329566725");
  assert.equal(purchase.extracted.recipientTaxNumber,"589845268");
  assert.equal(purchase.extracted.partyName,"Egypt Laptop","supplier is the counterparty");
  assert.equal(purchase.extracted.taxNumber,"329566725");

  const customerInvoiceText = "Invoice\nIssuer (From)\nTaxpayer Name : الشركة\nRegistration Number : #589845268\nRecipients (To)\nTaxpayer Name: الجامعة الأمريكية\nRegistration Number : #200128086\nCode Name";
  env.AI.run=async()=>({response:JSON.stringify({type:"purchase",partyName:"wrong party",taxNumber:"wrong",items:[]})});
  const sale=await invoke("POST","",{action:"ocrText",text:customerInvoiceText,pageNumber:1,totalPages:1});
  assert.equal(sale.extracted.type,"sales","company tax ID in Issuer(From) must force sales direction");
  assert.equal(sale.extracted.recipientName,"الجامعة الأمريكية");
  assert.equal(sale.extracted.recipientTaxNumber,"200128086");
  assert.equal(sale.extracted.partyName,"الجامعة الأمريكية","customer is the counterparty");
  assert.equal(sale.extracted.taxNumber,"200128086");
  delete env.AI;
});

test("financial workflow: bootstrap, double-entry review, invoice stock costing and duplicate protection", async () => {
  await invoke("GET","?resource=bootstrap");
  write("vendors/VENDOR-001",{code:"VENDOR-001",name:"Supplier Test",taxRegistrationNumber:"329566725"});
  write("clients/CUSTOMER-001",{code:"CUSTOMER-001",name:"Customer Test",taxRegistrationNumber:"200128086"});
  assert.equal(read("taxCodes/VAT-IN-14").taxType,"vat_input","standard input VAT code is seeded");
  assert.equal(read("taxCodes/VAT-OUT-14").taxType,"vat_output","standard output VAT code is seeded");
  assert.equal(read("taxCodes/VAT-IN-05").rate,5,"special input VAT code is seeded separately");
  assert.equal(read("taxCodes/VAT-OUT-05").rate,5,"special output VAT code is seeded separately");
  assert.equal(read("taxCodes/VAT-OUT-00").rate,0,"zero-rated sales code is seeded separately");
  assert.ok(read("chartOfAccounts/281"),"default supplier control account is created");
  assert.equal(read("chartOfAccounts/1240").subledgerType,"vendor","supplier advances have a separate asset control account");
  assert.equal(read("chartOfAccounts/2130").subledgerType,"customer","customer advances have a separate liability control account");
  assert.ok(read("chartOfAccounts/1210"),"default customer control account is created");
  assert.equal(read("chartOfAccounts/1120").subledgerType,"bankAccount","bank control account is analytical");
  assert.equal(read("bankAccounts/BDE-EGP").accountCode,"1120","Egyptian-pound export-development bank account is seeded");
  assert.equal(read("bankAccounts/BDE-EGP").currency,"EGP");
  assert.equal(read("bankAccounts/BDE-EGP").isDefault,true,"Egyptian-pound account is the default bank analytics record");
  assert.equal(read("bankAccounts/BDE-USD").accountCode,"1120","US-dollar export-development bank account is seeded");
  assert.equal(read("bankAccounts/BDE-USD").currency,"USD");
  assert.equal(read("bankAccounts/BDE-USD").isDefault,false);
  assert.equal(read("chartOfAccounts/65").isGroup,true,"maintenance expense group is created");
  assert.equal(read("chartOfAccounts/6501").type,"expense","maintenance expense ledger account is created");
  assert.equal(read("chartOfAccounts/6601").parentCode,"66","training account is nested under its expense group");
  assert.equal(read("chartOfAccounts/6701").name,"مواد ومستلزمات النظافة","cleaning materials expense is seeded");
  assert.equal(read("chartOfAccounts/6802").name,"مشروبات وقهوة وشاي ومياه","pantry beverages expense is seeded");
  assert.equal(read("chartOfAccounts/6901").name,"أدوات كتابية وقرطاسية","stationery expense is seeded");

  const journalDraft = await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-18",
    description:"Manual journal test",
    reference:"TEST-JRN-1",
    lines:[
      {accountCode:"6100",debit:100,credit:0,description:"Expense"},
      {accountCode:"1110",debit:0,credit:100,description:"Cash"}
    ]
  });
  assert.equal(journalDraft.status,"pending_review");
  assert.equal(journalDraft.balance.difference,0);
  const journalApproved = await invoke("POST","",{
    action:"review",id:journalDraft.id,decision:"approve",reason:"test approval"
  });
  assert.equal(journalApproved.status,"posted");
  assert.equal(read("journals/"+journalDraft.id).status,"posted");
  assert.equal(read("ledger/6100/2026-11/"+journalDraft.id+"_1").debit,100);

  const unbalanced = await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-18",
    description:"Unbalanced test",
    lines:[
      {accountCode:"6100",debit:50,credit:0},
      {accountCode:"1110",debit:0,credit:20}
    ]
  });
  assert.equal(unbalanced.status,"needs_correction");
  assert.ok(unbalanced.errors.some(x=>x.includes("غير متوازن")));
  assert.equal(read("reviewQueue/"+unbalanced.id),null,"invalid draft is not placed in approval queue");

  await invoke("POST","",{
    action:"saveMaster",kind:"costCenters",
    item:{code:"CC-PRJ-1",name:"Project 1 cost center",projectCode:"PRJ-1"}
  });
  await invoke("POST","",{
    action:"saveMaster",kind:"itemGroups",
    item:{code:"GROUP-1",name:"Test stock group"}
  });
  await assert.rejects(
    invoke("POST","",{action:"saveMaster",kind:"itemGroups",item:{code:"GROUP-1",name:"Attempted overwrite"}}),
    /مسجل بالفعل/
  );

  const customer = await invoke("POST","",{
    action:"saveMaster",kind:"parties",
    item:{code:"CUSTOMER-MASTER-01",name:"Customer Master Test",partyType:"customer",phone:"01000000000",taxNumber:"TAX-001"}
  });
  assert.equal(customer.item.code,"CUSTOMER-MASTER-01");
  assert.equal(read("clients/CUSTOMER-MASTER-01").name,"Customer Master Test","new finance customers are also registered in the main CRM");
  const supplierCreate = await invoke("POST","",{
    action:"saveMaster",kind:"parties",
    item:{code:"SUP-NEW-MASTER-01",name:"New Supplier Master Test",partyType:"vendor",phone:"01110000000",mobile:"01099998888",taxNumber:"589566777",commercialRegister:"CR-1001",contactPerson:"Contact Person",contactTitle:"Purchasing",email:"supplier@example.test",city:"Cairo",country:"Egypt",paymentTerms:"30 days",creditLimit:25000,currency:"EGP",bankName:"Test Bank",bankAccount:"12345",iban:"EG00TEST",address:"Test address",notes:"Created from invoice"}
  });
  assert.equal(supplierCreate.success,true);
  assert.equal(supplierCreate.created,true);
  assert.equal(read("vendors/SUP-NEW-MASTER-01").name,"New Supplier Master Test","supplier is added to the global supplier register");
  assert.equal(read("vendors/SUP-NEW-MASTER-01").companyName,"New Supplier Master Test","supplier company name remains readable by the CRM screen");
  assert.equal(read("vendors/SUP-NEW-MASTER-01").commercialRegister,"CR-1001","full master-data fields are stored in the CRM supplier record");
  assert.equal(read("vendors/SUP-NEW-MASTER-01").creditLimit,25000,"supplier credit limit is retained");
  assert.equal(read("parties/SUP-NEW-MASTER-01").taxRegistrationNumber,"589566777","supplier tax number is stored on the financial party master");
  assert.equal(read("parties/SUP-NEW-MASTER-01").iban,"EG00TEST","full supplier data is synchronized to the finance master");
  const supplierReadback=await invoke("GET","?resource=bootstrap");
  assert.equal(supplierReadback.parties["SUP-NEW-MASTER-01"].partyType,"vendor","saved supplier is visible again after server readback");
  const supplierRetry=await invoke("POST","",{
    action:"saveMaster",kind:"parties",
    item:{code:"SUP-NEW-MASTER-01",name:"New Supplier Master Test",partyType:"vendor",taxNumber:"589566777"}
  });
  assert.equal(supplierRetry.success,true);
  assert.equal(supplierRetry.linkedExisting,true,"retry returns a successful linked record rather than failing silently");
  const bootstrapAfterParty = await invoke("GET","?resource=bootstrap");
  assert.equal(bootstrapAfterParty.parties["CUSTOMER-MASTER-01"].partyType,"customer","finance picker bootstrap merges CRM clients and vendors");

  const supplierImport = await invoke("POST","",{
    action:"importMasters",kind:"parties",partyType:"vendor",
    rows:[
      {code:"SUP-IMPORT-01",name:"Imported Supplier One",phone:"01111111111"},
      {code:"SUP-IMPORT-02",name:"Imported Supplier Two",taxNumber:"TAX-002"}
    ]
  });
  assert.equal(supplierImport.count,2);
  assert.equal(read("vendors/SUP-IMPORT-01").name,"Imported Supplier One");
  assert.equal(read("parties/SUP-IMPORT-02").partyType,"vendor");
  const supplierUpsert = await invoke("POST","",{action:"importMasters",kind:"parties",partyType:"vendor",rows:[{code:"SUP-IMPORT-01",name:"Updated supplier",phone:""}]});
  assert.equal(supplierUpsert.updated,1,"an existing customer/supplier code updates the current record");
  assert.equal(read("vendors/SUP-IMPORT-01").name,"Updated supplier");
  assert.equal(read("vendors/SUP-IMPORT-01").phone,"01111111111","blank spreadsheet cells do not erase existing contact data");
  assert.equal(read("vendors/SUP-IMPORT-01").id,undefined,"the import does not manufacture a replacement record ID");
  await invoke("POST","",{
    action:"saveMaster",kind:"items",
    item:{code:"ITEM-001",name:"Test stock item",unit:"piece",groupCode:"GROUP-1",version:"V1",warehouseCode:"default"}
  });
  write("projects/PRJ-1",{code:"PRJ-1",name:"Project 1",vendorCodes:["VENDOR-001"],clientCodes:[]});
  const purchase = await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-001",projectCode:"PRJ-1",
    partyId:"VENDOR-001",partyName:"Supplier Test",currency:"EGP",taxCode:"VAT-IN-14",taxAmount:"",taxRate:14,discount:10,
    lines:[{description:"Test stock",kind:"stock",itemCode:"ITEM-001",quantity:2,unitPrice:50,discount:0,warehouseCode:"default"}]
  });
  assert.equal(purchase.status,"pending_review");
  assert.equal(purchase.totals.net,90,"invoice-level discount is allocated across lines");
  assert.equal(purchase.totals.tax,12.6);
  assert.equal(read("documents/"+purchase.id).taxCode,"VAT-IN-14","input VAT code is retained on the purchase invoice");
  const earlySpecialRate=await invoke("POST","",{action:"submitInvoice",type:"purchase",date:"2026-07-01",number:"PUR-5-EARLY",partyId:"VENDOR-001",partyName:"Supplier Test",currency:"EGP",taxCode:"VAT-IN-05",lines:[{description:"Production machine",kind:"stock",itemCode:"ITEM-001",quantity:1,unitPrice:100}]});
  assert.equal(earlySpecialRate.status,"pending_review");
  assert.equal(read("documents/"+earlySpecialRate.id).taxCode,"VAT-IN-05","the selected VAT code is kept on the invoice");
  assert.equal(read("documents/"+earlySpecialRate.id).taxRate,5,"the rate follows the selected code");
  assert.ok(earlySpecialRate.errors.some(x=>x.includes("غير سارٍ بتاريخ الفاتورة")),"a code that is not effective on the invoice date is rejected");
  assert.ok(read("reviewQueue/"+earlySpecialRate.id));
  const unclassifiedVat=await invoke("POST","",{action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-VAT-NO-CODE",partyId:"VENDOR-001",partyName:"Supplier Test",currency:"EGP",taxRate:5,lines:[{description:"Equipment",kind:"stock",itemCode:"ITEM-001",quantity:1,unitPrice:100}]});
  assert.equal(unclassifiedVat.status,"pending_review","a missing or nonstandard VAT choice is normalized to the fixed 14% code");
  assert.equal(read("documents/"+unclassifiedVat.id).taxCode,"VAT-IN-14");
  assert.equal(read("documents/"+unclassifiedVat.id).taxRate,14);
  assert.equal(unclassifiedVat.totals.vat,14);
  assert.ok(!unclassifiedVat.errors.some(x=>x.includes("كود ضريبي")));
  assert.ok(read("reviewQueue/"+unclassifiedVat.id));
  await invoke("POST","",{
    action:"saveMaster",kind:"bankAccounts",
    item:{code:"1120",name:"Main Test Bank",accountCode:"1120"}
  });
  assert.equal(read("bankAccounts/1120").accountCode,"1120","bank account master is linked to a valid ledger account");

  write("chartOfAccounts/6200",{code:"6200",name:"رسوم وضرائب أخرى",type:"expense",nature:"debit",active:true});
  write("parties/VENDOR-TAX-01",{code:"VENDOR-TAX-01",name:"Other Tax Supplier",partyType:"vendor",active:true});
  const additionalTax=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-OTHER-TAX-01",
    partyId:"VENDOR-TAX-01",partyName:"Other Tax Supplier",currency:"EGP",taxCode:"",taxRate:4,taxAmount:"",
    otherTaxes:[{description:"Stamp tax",rate:1,amount:"",accountCode:"6200"}],
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]
  });
  assert.equal(additionalTax.status,"pending_review");
  assert.equal(additionalTax.totals.vat,14,"the fixed primary VAT is calculated at 14%");
  assert.equal(additionalTax.totals.otherTax,1,"an additional tax is calculated separately");
  assert.equal(additionalTax.totals.total,115,"the supplier total includes both taxes");
  assert.equal(read("documents/"+additionalTax.id).taxCode,"VAT-IN-14");
  const additionalTaxPosted=await invoke("POST","",{action:"review",id:additionalTax.id,decision:"approve",reason:"separate tax test"});
  assert.equal(additionalTaxPosted.status,"posted");
  const additionalTaxJournal=read("journals/"+additionalTaxPosted.journalId);
  assert.ok(additionalTaxJournal.lines.some(line=>line.accountCode==="1410"&&line.debit===14),"primary VAT posts to input VAT only");
  assert.ok(additionalTaxJournal.lines.some(line=>line.accountCode==="6200"&&line.debit===1),"additional tax posts to its selected account");
  assert.ok(additionalTaxJournal.lines.some(line=>line.accountCode==="281"&&line.credit===115),"supplier control includes both taxes");

  write("taxCodes/WHT-TEST",{code:"WHT-TEST",name:"Withholding Tax Test",taxType:"withholding",rate:1,active:true});
  const editableWithholdingAccount=await invoke("POST","",{action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-WHT-EDITABLE-01",
    partyId:"VENDOR-TAX-01",partyName:"Other Tax Supplier",currency:"EGP",
    otherTaxes:[{description:"Withholding tax",taxCode:"WHT-TEST",rate:1,accountCode:"6200"}],
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]
  });
  assert.equal(editableWithholdingAccount.status,"pending_review");
  const editableWithholdingPosted=await invoke("POST","",{action:"review",id:editableWithholdingAccount.id,decision:"approve",reason:"reviewer-selected withholding ledger account"});
  assert.equal(editableWithholdingPosted.status,"posted");
  const editableWithholdingJournal=read("journals/"+editableWithholdingPosted.journalId);
  assert.ok(editableWithholdingJournal.lines.some(line=>line.accountCode==="6200"&&line.debit===1),"the selected active account is retained when posting a withholding tax line");

  const fixedOverride=await invoke("POST","",{action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-VAT-OVERRIDE-01",partyId:"VENDOR-001",partyName:"Supplier Test",currency:"EGP",taxAmount:12,otherTaxes:[],lines:[{description:"Tax override test",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]});
  assert.equal(fixedOverride.totals.vat,12,"a user-entered fixed primary VAT amount overrides the 14% calculation");
  assert.equal(read("documents/"+fixedOverride.id).taxRate,14,"manual VAT amount does not change the fixed VAT code rate");

  const correction = await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-CORR-01",
    partyId:"SUP-IMPORT-01",partyName:"Imported Supplier One",
    lines:[{description:"Missing stock code",kind:"stock",itemCode:"",quantity:1,unitPrice:20}]
  });
  assert.equal(correction.status,"pending_review","a missing stock code is queued for reviewer completion");
  assert.ok(read("reviewQueue/"+correction.id));
  await invoke("POST","",{
    action:"addAttachment",documentId:correction.id,
    attachment:{id:"ATTACH-ORIGINAL",fileName:"invoice-original.jpg",mimeType:"image/jpeg",size:100}
  });
  const corrected = await invoke("POST","",{
    action:"updateReviewInvoice",id:correction.id,
    invoice:{invoiceType:"purchase",date:"2026-11-18",number:"PUR-CORR-01",partyId:"SUP-IMPORT-01",partyName:"Imported Supplier One",currency:"EGP",taxRate:0,taxAmount:"",discount:0},
    lines:[{description:"Corrected stock code",kind:"stock",itemCode:"ITEM-001",quantity:1,unitPrice:20}]
  });
  assert.equal(corrected.status,"pending_review");
  assert.deepEqual(corrected.errors,[],"the reviewer can correct the missing stock code before approval");
  assert.equal(read("documents/"+correction.id+"/attachments/ATTACH-ORIGINAL").fileName,"invoice-original.jpg","review edits preserve the original scanned invoice attachment");

  const purchasePosted = await invoke("POST","",{
    action:"review",id:purchase.id,decision:"approve",reason:"purchase approval"
  });
  assert.equal(purchasePosted.status,"posted");
  const projectInvoiceEvents=Object.values(read("projects/PRJ-1/events")||{});
  const projectInvoiceEvent=projectInvoiceEvents.find(event=>event&&event.sourceDocumentId===purchase.id);
  assert.ok(projectInvoiceEvent,"an approved invoice with a project code creates a project timeline event");
  assert.equal(projectInvoiceEvent.accountingStatus,"posted");
  assert.equal(projectInvoiceEvent.accountingJournalId,purchasePosted.journalId);
  const purchaseJournal = read("journals/"+purchasePosted.journalId);
  assert.ok(purchaseJournal.lines.some(x=>x.accountCode==="1300"&&x.debit===90),"a stock-only purchase invoice posts its value to inventory");
  assert.equal(purchaseJournal.lines.some(x=>x.accountCode==="6100"&&x.debit>0),false,"a stock-only purchase invoice must not create an operating expense");
  const purchaseStock = read("inventory/balances/default/ITEM-001");
  assert.equal(purchaseStock.quantity,2);
  assert.equal(purchaseStock.value,90);
  assert.equal(purchaseStock.averageCost,45);
  const supplierLines = Object.values(read("partyLedger/vendor/VENDOR-001/2026-11") || {});
  assert.ok(supplierLines.some(x=>x.credit===102.6),"supplier subledger records the full invoice total");
  const supplierPayment=await invoke("POST","",{action:"submitCash",movementType:"supplier_payment",date:"2026-11-18",amount:150,currency:"EGP",partyId:"VENDOR-001",partyName:"Supplier Test",cashAccountCode:"1110",description:"Supplier payment and advance"});
  const supplierPaymentPosted=await invoke("POST","",{action:"review",id:supplierPayment.id,decision:"approve",reason:"test supplier settlement"});
  assert.equal(supplierPaymentPosted.status,"posted");
  const supplierPaymentJournal=read("journals/"+supplierPaymentPosted.journalId);
  assert.ok(supplierPaymentJournal.lines.some(x=>x.accountCode==="281"&&x.debit===102.6&&x.partyId==="VENDOR-001"),"supplier payment settles only open payable");
  assert.ok(supplierPaymentJournal.lines.some(x=>x.accountCode==="1240"&&x.debit===47.4&&x.partyId==="VENDOR-001"),"supplier overpayment is recognized as a supplier advance asset");

  const projectRows = Object.values(read("costLedger/CC-PRJ-1/2026-11") || {});
  assert.ok(projectRows.some(x=>x.debit===90&&x.projectCode==="PRJ-1"),"invoice expense/inventory line carries the project cost center");

  const mixedPurchase = await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-MIX-EXP-01",
    partyId:"VENDOR-001",partyName:"Supplier Test",currency:"EGP",
    lines:[
      {description:"إصلاح وحدة تكييف",kind:"service",accountCode:"6503",quantity:1,unitPrice:1500},
      {description:"دورة تدريب للعاملين",kind:"service",accountCode:"6601",quantity:2,unitPrice:500},
      {description:"مستلزمات نظافة",kind:"service",accountCode:"6701",quantity:5,unitPrice:100}
    ]
  });
  assert.equal(mixedPurchase.status,"pending_review","expense invoice is accepted without inventory item codes");
  const expensePosted=await invoke("POST","",{action:"review",id:mixedPurchase.id,decision:"approve",reason:"expense invoice approval"});
  assert.equal(expensePosted.status,"posted");
  const expenseJournal=read("journals/"+expensePosted.journalId);
  assert.ok(expenseJournal.lines.some(x=>x.accountCode==="6503"&&x.debit===1500),"maintenance line posts to maintenance expense");
  assert.ok(expenseJournal.lines.some(x=>x.accountCode==="6601"&&x.debit===1000),"training line posts to training expense");
  assert.ok(expenseJournal.lines.some(x=>x.accountCode==="6701"&&x.debit===500),"cleaning supplies post to cleaning expense");
  assert.equal(read("inventory/balances/default/ITEM-001").quantity,2,"service/expense lines do not change inventory quantity");
  assert.ok(expenseJournal.lines.some(x=>x.accountCode==="1240"&&x.credit===47.4&&x.partyId==="VENDOR-001"),"new supplier invoice automatically applies the outstanding supplier advance");
  assert.ok(expenseJournal.lines.some(x=>x.accountCode==="281"&&x.debit===47.4&&x.partyId==="VENDOR-001"),"supplier advance clearing reduces accounts payable");

  const editableExpenseAccount=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-EDITABLE-ACC-01",
    partyId:"VENDOR-001",partyName:"Supplier Test",
    lines:[{description:"Training",kind:"service",accountCode:"4100",quantity:1,unitPrice:100}]
  });
  assert.equal(editableExpenseAccount.status,"pending_review","an active posting account remains selectable even when its nature differs from the invoice type");
  assert.ok(!editableExpenseAccount.errors.some(x=>x.includes("مصروف صحيح")));
  assert.equal(read("documents/"+editableExpenseAccount.id).lines[0].accountCode,"4100","the chosen account is preserved on the invoice");

  const duplicate = await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-001",
    partyId:"VENDOR-001",partyName:"Supplier Test",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,discount:10,
    lines:[{description:"Test stock",kind:"stock",itemCode:"ITEM-001",quantity:2,unitPrice:50,discount:0,warehouseCode:"default"}]
  });
  assert.equal(duplicate.status,"duplicate_review","duplicate invoice must enter a dedicated review status");
  assert.ok(duplicate.warnings.length>0,"duplicate invoice is flagged");
  await assert.rejects(
    invoke("POST","",{action:"review",id:duplicate.id,decision:"approve",reason:"duplicate"}),
    /مكررة/
  );

  const sale = await invoke("POST","",{
    action:"submitInvoice",type:"sales",date:"2026-11-18",number:"SAL-001",
    partyId:"CUSTOMER-001",partyName:"Customer Test",currency:"EGP",taxCode:"VAT-OUT-14",taxAmount:"",taxRate:14,
    lines:[{description:"Test stock sale",kind:"stock",itemCode:"ITEM-001",quantity:1,unitPrice:200,discount:0,warehouseCode:"default"}]
  });
  const salePosted = await invoke("POST","",{action:"review",id:sale.id,decision:"approve",reason:"sale approval"});
  assert.equal(salePosted.status,"posted");
  assert.equal(read("documents/"+sale.id).taxCode,"VAT-OUT-14","output VAT code is retained on the sales invoice");
  const saleStock = read("inventory/balances/default/ITEM-001");
  assert.equal(saleStock.quantity,1);
  assert.equal(saleStock.value,45);
  const saleJournal = read("journals/"+salePosted.journalId);
  const saleCogsJournalId=read("documents/"+sale.id+"/cogsJournalId");
  assert.ok(saleCogsJournalId,"sale creates a separate linked COGS journal");
  const saleCogsJournal=read("journals/"+saleCogsJournalId);
  assert.equal(saleCogsJournal.sourceType,"salesInvoiceCogs");
  assert.equal(saleCogsJournal.relatedJournalId,saleJournal.id);
  assert.ok(saleCogsJournal.lines.some(x=>x.accountCode==="5100"&&x.debit===45),"sale posts cost of goods sold in the linked COGS journal");
  assert.ok(saleCogsJournal.lines.some(x=>x.accountCode==="1300"&&x.credit===45),"the linked COGS journal credits inventory");
  const customerReceipt=await invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-11-18",amount:250,currency:"EGP",partyId:"CUSTOMER-001",partyName:"Customer Test",cashAccountCode:"1110",description:"Customer receipt with advance"});
  const customerReceiptPosted=await invoke("POST","",{action:"review",id:customerReceipt.id,decision:"approve",reason:"test customer settlement"});
  assert.equal(customerReceiptPosted.status,"posted");
  const customerReceiptJournal=read("journals/"+customerReceiptPosted.journalId);
  assert.ok(customerReceiptJournal.lines.some(x=>x.accountCode==="1210"&&x.credit===228&&x.partyId==="CUSTOMER-001"),"customer receipt settles the existing receivable");
  assert.ok(customerReceiptJournal.lines.some(x=>x.accountCode==="2130"&&x.credit===22&&x.partyId==="CUSTOMER-001"),"customer overpayment is recognized as a customer advance liability");

  const followingSale=await invoke("POST","",{action:"submitInvoice",type:"sales",date:"2026-11-18",number:"SAL-ADV-APPLY-01",partyId:"CUSTOMER-001",partyName:"Customer Test",currency:"EGP",taxRate:0,lines:[{description:"Service following customer advance",kind:"service",incomeAccountCode:"4200",quantity:1,unitPrice:100}]});
  const followingSalePosted=await invoke("POST","",{action:"review",id:followingSale.id,decision:"approve",reason:"apply customer advance"});
  assert.equal(followingSalePosted.status,"posted");
  const followingSaleJournal=read("journals/"+followingSalePosted.journalId);
  assert.ok(followingSaleJournal.lines.some(x=>x.accountCode==="2130"&&x.debit===22&&x.partyId==="CUSTOMER-001"),"new sale automatically applies the available customer advance");
  assert.ok(followingSaleJournal.lines.some(x=>x.accountCode==="1210"&&x.credit===22&&x.partyId==="CUSTOMER-001"),"customer advance application reduces the new receivable");

});

test("review inbox retains incomplete invoices and lets reviewers correct them without losing attachments", async () => {
  await invoke("GET","?resource=bootstrap");
  write("vendors/VENDOR-REVIEW-01",{code:"VENDOR-REVIEW-01",name:"Review Supplier",partyType:"vendor"});
  write("parties/VENDOR-REVIEW-01",{code:"VENDOR-REVIEW-01",name:"Review Supplier",partyType:"vendor"});
  const payload={
    action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-REVIEW-FLOW-01",
    partyId:"VENDOR-REVIEW-01",partyName:"Review Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]
  };
  const submitted=await invoke("POST","",payload);
  assert.equal(submitted.status,"pending_review");
  const inbox=await invoke("GET","?resource=review");
  const queued=inbox.items[submitted.id];
  assert.ok(queued,"a submitted invoice must be visible in the review queue");
  assert.equal(queued.invoiceType,"purchase");
  assert.equal(queued.createdByName,"Finance Test");
  assert.equal(queued.total,114);
  const detail=await invoke("GET","?resource=document&id="+encodeURIComponent(submitted.id));
  assert.equal(detail.item.id,submitted.id);
  assert.equal(detail.item.lines[0].description,"Maintenance service");

  const attachment={id:"ATT-REVIEW-01",fileName:"invoice-original.pdf",mimeType:"application/pdf",size:4096};
  write("documents/"+submitted.id+"/attachments/"+attachment.id,attachment);
  write("documents/"+submitted.id+"/attachmentUploadStatus","pending");
  write("documents/"+submitted.id+"/attachmentFileName","invoice-original.pdf");

  const incomplete=await invoke("POST","",{
    action:"updateReviewInvoice",id:submitted.id,
    invoice:{invoiceType:"purchase",date:"2026-11-18",number:"PUR-REVIEW-FLOW-01",partyId:"VENDOR-REVIEW-01",partyName:"Review Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxType:"vat_input",taxRate:14,taxAmount:"",discount:0},
    lines:[]
  });
  assert.equal(incomplete.status,"pending_review","reviewer can retain an incomplete invoice in the queue while correcting it");
  assert.equal(read("reviewQueue/"+submitted.id).status,"pending_review");
  assert.equal(read("documents/"+submitted.id+"/status"),"pending_review");
  assert.ok(read("documents/"+submitted.id+"/errors").length>0,"missing invoice lines are visible to the reviewer as validation errors");
  assert.equal(read("documents/"+submitted.id+"/attachments/"+attachment.id).fileName,"invoice-original.pdf","review submission preserves the original scanned invoice");
  assert.equal(read("documents/"+submitted.id+"/attachmentUploadStatus"),"pending","a pending upload remains pending after resubmission");
  const afterIncomplete=await invoke("GET","?resource=review");
  assert.ok(afterIncomplete.items[submitted.id],"incomplete documents must remain visible in the reviewer inbox");

  const repaired=await invoke("POST","",{
    action:"updateReviewInvoice",id:submitted.id,
    invoice:{invoiceType:"purchase",date:"2026-11-18",number:"PUR-REVIEW-FLOW-01",partyId:"VENDOR-REVIEW-01",partyName:"Review Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxType:"vat_input",taxRate:14,taxAmount:"",discount:0},
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100,discount:0}]
  });
  assert.equal(repaired.status,"pending_review");
  assert.deepEqual(repaired.errors,[],"reviewer fixes the missing line details");
  assert.equal(read("documents/"+submitted.id+"/attachments/"+attachment.id).fileName,"invoice-original.pdf");
  assert.equal(read("documents/"+submitted.id+"/attachmentUploadStatus"),"pending");
});
test("invoice remains in review when its Drive attachment upload is pending", async () => {
  await invoke("GET","?resource=bootstrap");
  write("vendors/VENDOR-ATTACH-01",{code:"VENDOR-ATTACH-01",name:"Attachment Supplier",partyType:"vendor"});
  write("parties/VENDOR-ATTACH-01",{code:"VENDOR-ATTACH-01",name:"Attachment Supplier",partyType:"vendor"});
  const submitted=await invoke("POST","",{action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-ATTACH-01",partyId:"VENDOR-ATTACH-01",partyName:"Attachment Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,lines:[
    {description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}
  ]});
  assert.equal(submitted.status,"pending_review");
  assert.ok(read("reviewQueue/"+submitted.id),"invoice is placed in the review queue before any Drive upload is attempted");
  const pending=await invoke("POST","",{action:"setAttachmentUploadStatus",documentId:submitted.id,status:"pending",fileName:"invoice.jpg",error:"Google Drive is not configured"});
  assert.equal(pending.success,true);
  assert.equal(read("documents/"+submitted.id).status,"pending_review","attachment failure must not change the invoice's review status");
  assert.equal(read("documents/"+submitted.id).attachmentUploadStatus,"pending");
  assert.equal(read("documents/"+submitted.id).attachmentFileName,"invoice.jpg");
  assert.equal(read("reviewQueue/"+submitted.id).attachmentUploadStatus,"pending","reviewers can see that the attachment still needs uploading");
  const uploaded=await invoke("POST","",{action:"setAttachmentUploadStatus",documentId:submitted.id,status:"uploaded"});
  assert.equal(uploaded.success,true);
  assert.equal(read("documents/"+submitted.id).attachmentUploadStatus,undefined,"successful retry removes the pending marker");
  assert.equal(read("reviewQueue/"+submitted.id).attachmentUploadStatus,undefined);
  assert.ok(read("reviewQueue/"+submitted.id),"successful attachment retry does not remove the invoice from review");
});

test("supplier linking, delegated invoice completion, staff custody and advances", async () => {
  await invoke("GET","?resource=bootstrap");
  write("vendors/VENDOR-LEGACY",{code:"VENDOR-LEGACY",name:"Legacy Supplier",taxRegistrationNumber:"TX-8899",phone:"01000000000"});
  const linked=await invoke("POST","",{action:"saveMaster",kind:"parties",item:{code:"VENDOR-LEGACY",name:"Legacy Supplier",partyType:"vendor",taxNumber:"TX-8899"}});
  assert.equal(linked.success,true);
  assert.equal(linked.linkedExisting,true);
  assert.equal(read("parties/VENDOR-LEGACY").taxRegistrationNumber,"TX-8899","legacy supplier tax registration is preserved");
  assert.equal(read("vendors/VENDOR-LEGACY").name,"Legacy Supplier","existing CRM supplier remains unchanged");

  const newVendor=await invoke("POST","",{action:"saveMaster",kind:"parties",item:{
    code:"VENDOR-NEW-01",name:"New Test Supplier",partyType:"vendor",taxNumber:"TX-NEW-01",
    phone:"01012345678",email:"supplier@example.test",paymentTerms:"30 days"
  }});
  assert.equal(newVendor.success,true);
  assert.equal(adminPutRootCalls[adminPutRootCalls.length-1].path,"vendors/VENDOR-NEW-01","supplier CRM record is saved with a path-scoped PUT, not a root PATCH");
  assert.equal(read("vendors/VENDOR-NEW-01").name,"New Test Supplier");
  assert.equal(read("vendors/VENDOR-NEW-01").taxRegistrationNumber,"TX-NEW-01");
  assert.equal(read("parties/VENDOR-NEW-01").email,"supplier@example.test","the finance subledger master is synchronized");
  assert.equal(newVendor.created,true);

  const newClient=await invoke("POST","",{action:"saveMaster",kind:"parties",item:{
    code:"CLIENT-NEW-01",name:"New Test Customer",partyType:"customer",taxNumber:"TX-CLIENT-01",mobile:"01098765432"
  }});
  assert.equal(newClient.success,true);
  assert.equal(adminPutRootCalls[adminPutRootCalls.length-1].path,"clients/CLIENT-NEW-01","customer CRM record is saved directly to its own path");
  assert.equal(read("clients/CLIENT-NEW-01").mobile,"01098765432");
  assert.equal(read("parties/CLIENT-NEW-01").partyType,"customer");

  write("users/EMPLOYEE-01",{uid:"EMPLOYEE-01",status:"active",fullName:"Employee One",username:"employee.one",role:"user"});
  const draft=await invoke("POST","",{action:"saveInvoiceDraft",type:"purchase",date:"2026-11-18",number:"ASSIGN-001",partyId:"VENDOR-LEGACY",partyName:"Legacy Supplier",lines:[
    {description:"Stationery supplies",kind:"stock",itemCode:"",quantity:1,unitPrice:300,accountCode:"6901"}
  ]});
  assert.equal(draft.status,"draft");
  const assigned=await invoke("POST","",{action:"assignInvoice",invoiceId:draft.id,assigneeUid:"EMPLOYEE-01",instruction:"صنّف البند كمستلزمات مكتبية واربط حسابه الصحيح"});
  assert.equal(assigned.status,"assigned");
  assert.equal(read("tasks/EMPLOYEE-01/"+assigned.taskId).kind,"financialAssignment");
  assert.equal(read("cashCustodyNotifications/EMPLOYEE-01/"+assigned.assignmentId).type,"financialAssignment");

  const previousUid=claims.sub,previousRole=profile.role,previousName=profile.fullName;
  claims.sub="EMPLOYEE-01";profile.role="user";profile.fullName="Employee One";
  const assignmentList=await invoke("GET","?resource=assignments");
  assert.equal(assignmentList.items.length,1,"assignee only sees their own open assignment");
  const completed=await invoke("POST","",{action:"completeInvoiceAssignment",assignmentId:assigned.assignmentId,lines:[
    {index:0,kind:"service",accountCode:"6901"}
  ]});
  assert.equal(completed.status,"returned_to_creator");
  assert.equal(read("documents/"+draft.id).status,"returned_to_creator");
  assert.equal(read("cashCustodyNotifications/"+previousUid+"/"+read("documents/"+draft.id).returnedTaskId).type,"financialAssignmentReturned");
  assert.equal(read("tasks/EMPLOYEE-01/"+assigned.taskId+"/status"),"completed");

  claims.sub=previousUid;profile.role=previousRole;profile.fullName=previousName;
  const resubmitted=await invoke("POST","",{action:"submitInvoice",id:draft.id,type:"purchase",date:"2026-11-18",number:"ASSIGN-001",partyId:"VENDOR-LEGACY",partyName:"Legacy Supplier",lines:[
    {description:"Stationery supplies",kind:"service",accountCode:"6901",quantity:1,unitPrice:300}
  ]});
  assert.equal(resubmitted.status,"pending_review","creator can submit a returned delegated invoice");
  assert.equal(read("tasks/test-admin/"+read("documents/"+draft.id).returnedTaskId+"/status"),"completed");

  // The sender can edit a live assignment, reassign it, and archive its own history.
  write("users/EMPLOYEE-02",{uid:"EMPLOYEE-02",status:"active",fullName:"Employee Two",username:"employee.two",role:"user"});
  const managedDraft=await invoke("POST","",{action:"saveInvoiceDraft",type:"purchase",date:"2026-11-19",number:"ASSIGN-MANAGE-01",partyId:"VENDOR-LEGACY",partyName:"Legacy Supplier",lines:[
    {description:"Office consumables",kind:"service",quantity:1,unitPrice:120,accountCode:"6901"}
  ]});
  const managedAssignment=await invoke("POST","",{action:"assignInvoice",invoiceId:managedDraft.id,assigneeUid:"EMPLOYEE-01",instruction:"مراجعة أولية"});
  const assignmentEdit=await invoke("POST","",{action:"manageInvoiceAssignment",mode:"update",scope:"sent",assignmentId:managedAssignment.assignmentId,instruction:"يرجى مراجعة التصنيف والحساب",invoice:{number:"ASSIGN-MANAGE-EDIT"},lines:[
    {description:"Office consumables updated",kind:"service",quantity:1,unitPrice:150,accountCode:"6901"}
  ]});
  assert.equal(assignmentEdit.success,true);
  assert.equal(read("documents/"+managedDraft.id).number,"ASSIGN-MANAGE-EDIT");
  assert.equal(read("documents/"+managedDraft.id).lines[0].description,"Office consumables updated");
  assert.equal(read("assignments/EMPLOYEE-01/"+managedAssignment.assignmentId).instruction,"يرجى مراجعة التصنيف والحساب");
  const reassigned=await invoke("POST","",{action:"manageInvoiceAssignment",mode:"reassign",scope:"sent",assignmentId:managedAssignment.assignmentId,nextAssigneeUid:"EMPLOYEE-02",instruction:"استكمل المراجعة النهائية"});
  assert.equal(reassigned.status,"assigned");
  assert.equal(read("documents/"+managedDraft.id).assignedTo,"EMPLOYEE-02");
  assert.equal(read("assignments/EMPLOYEE-01/"+managedAssignment.assignmentId).status,"forwarded");
  assert.equal(read("tasks/EMPLOYEE-01/"+managedAssignment.taskId+"/status"),"completed");
  const latestAssignment=reassigned.assignmentId;

  claims.sub="EMPLOYEE-02";profile.role="user";profile.fullName="Employee Two";
  const receiverList=await invoke("GET","?resource=assignments");
  assert.ok(receiverList.items.some(item=>item.id===latestAssignment));
  const archivedIncoming=await invoke("POST","",{action:"manageInvoiceAssignment",mode:"archive",scope:"received",assignmentId:latestAssignment});
  assert.equal(archivedIncoming.archived,true);
  const incomingAfterArchive=await invoke("GET","?resource=assignments");
  assert.equal(incomingAfterArchive.items.find(item=>item.id===latestAssignment).archivedAt>0,true);
  await invoke("POST","",{action:"manageInvoiceAssignment",mode:"restore",scope:"received",assignmentId:latestAssignment});
  const removedByReceiver=await invoke("POST","",{action:"manageInvoiceAssignment",mode:"delete",scope:"received",assignmentId:latestAssignment,reason:"لا أستطيع إكمال التكليف"});
  assert.equal(removedByReceiver.status,"returned_to_creator");
  assert.equal(read("documents/"+managedDraft.id).status,"returned_to_creator");
  assert.equal(read("assignments/EMPLOYEE-02/"+latestAssignment).status,"returned_to_creator");
  assert.equal(read("sentAssignments/test-admin/"+latestAssignment).status,"returned_to_creator");
  claims.sub=previousUid;profile.role=previousRole;profile.fullName=previousName;
  const senderList=await invoke("GET","?resource=assignments");
  assert.ok(senderList.sentItems.some(item=>item.id===latestAssignment&&item.status==="returned_to_creator"));
  const archivedOutgoing=await invoke("POST","",{action:"manageInvoiceAssignment",mode:"archive",scope:"sent",assignmentId:latestAssignment});
  assert.equal(archivedOutgoing.archived,true);
  const senderArchive=await invoke("GET","?resource=assignments");
  assert.equal(senderArchive.sentItems.find(item=>item.id===latestAssignment).archivedAt>0,true);
  await invoke("POST","",{action:"manageInvoiceAssignment",mode:"restore",scope:"sent",assignmentId:latestAssignment});
  const removedFromOutbox=await invoke("POST","",{action:"manageInvoiceAssignment",mode:"delete",scope:"sent",assignmentId:latestAssignment,reason:"حذف سجل التحويل من قائمتي"});
  assert.equal(removedFromOutbox.deleted,true);
  assert.equal(read("documents/"+managedDraft.id).status,"returned_to_creator","deleting an assignment history item must not delete its invoice");
  assert.equal(read("sentAssignments/test-admin/"+latestAssignment).deletedAt>0,true);
  await assert.rejects(invoke("POST","",{action:"manageInvoiceAssignment",mode:"delete",scope:"sent",assignmentId:latestAssignment}),/غير موجودة|صلاحية/);

  const custody=await invoke("POST","",{action:"submitCash",movementType:"employee_custody",date:"2026-11-18",amount:500,currency:"EGP",description:"Employee cash custody",employeeUid:"EMPLOYEE-01",cashAccountCode:"1110"});
  const custodyPosted=await invoke("POST","",{action:"review",id:custody.id,decision:"approve",reason:"custody handover"});
  assert.equal(custodyPosted.status,"posted");
  assert.equal(read("documents/"+custody.id).status,"posted","employee custody approval must finalize its source document");
  assert.equal(read("documents/"+custody.id).journalId,custodyPosted.journalId,"the source document must link to the one posted journal");
  assert.equal(read("reviewQueue/"+custody.id),null,"employee custody must be removed from the review queue in the same transaction");
  assert.equal(read("sourceLocks/cash_"+custody.id).journalId,custodyPosted.journalId,"the source lock must point at the posted journal");
  const custodyLines=Object.values(read("partyLedger/employeeCustody/EMPLOYEE-01/2026-11")||{});
  assert.ok(custodyLines.some(x=>x.accountCode==="1220"&&x.debit===500),"employee custody is posted to control account 1220 and staff subledger");
  assert.ok(Object.keys(read("cashCustodies/EMPLOYEE-01/transactions")||{}).length>0,"custody handover appears in the existing personal cash-custody book");
  const custodyRowsAfterPost=Object.values(read("partyLedger/employeeCustody/EMPLOYEE-01/2026-11")||{}).length;
  write("documents/"+custody.id+"/status","pending_review");
  write("reviewQueue/"+custody.id,{id:custody.id,status:"pending_review",type:"cash"});
  const reconciled=await invoke("POST","",{action:"review",id:custody.id,decision:"approve",reason:"recover legacy partial posting"});
  assert.equal(reconciled.status,"posted");
  assert.equal(reconciled.reconciled,true,"a legacy source lock repairs a stale review state instead of reposting");
  assert.equal(reconciled.journalId,custodyPosted.journalId);
  assert.equal(read("documents/"+custody.id).status,"posted");
  assert.equal(read("reviewQueue/"+custody.id),null);
  assert.equal(Object.values(read("partyLedger/employeeCustody/EMPLOYEE-01/2026-11")||{}).length,custodyRowsAfterPost,"reconciliation must not duplicate party-ledger lines");

  const advance=await invoke("POST","",{action:"submitCash",movementType:"employee_advance",date:"2026-11-18",amount:400,currency:"EGP",description:"Employee advance",employeeUid:"EMPLOYEE-01",cashAccountCode:"1110"});
  const advancePosted=await invoke("POST","",{action:"review",id:advance.id,decision:"approve",reason:"advance issue"});
  assert.equal(advancePosted.status,"posted");
  const advanceLines=Object.values(read("partyLedger/employeeAdvance/EMPLOYEE-01/2026-11")||{});
  assert.ok(advanceLines.some(x=>x.accountCode==="1230"&&x.debit===400),"employee advance is posted to separate control account 1230");

  const recovery=await invoke("POST","",{action:"submitCash",movementType:"employee_advance_recovery",date:"2026-11-18",amount:150,currency:"EGP",description:"Advance recovery",employeeUid:"EMPLOYEE-01",cashAccountCode:"1110"});
  const recoveryPosted=await invoke("POST","",{action:"review",id:recovery.id,decision:"approve",reason:"advance recovered"});
  assert.equal(recoveryPosted.status,"posted");
  const finalAdvanceRows=Object.values(read("partyLedger/employeeAdvance/EMPLOYEE-01/2026-11")||{});
  const finalAdvanceBalance=finalAdvanceRows.reduce((sum,x)=>sum+Number(x.debit||0)-Number(x.credit||0),0);
  assert.equal(finalAdvanceBalance,250,"advance recovery reduces the employee's separate loan balance");

  const excessRecovery=await invoke("POST","",{action:"submitCash",movementType:"employee_advance_recovery",date:"2026-11-18",amount:300,currency:"EGP",description:"Excess recovery",employeeUid:"EMPLOYEE-01",cashAccountCode:"1110"});
  await assert.rejects(invoke("POST","",{action:"review",id:excessRecovery.id,decision:"approve",reason:"must not over recover"}),/أكبر من رصيد السلفة/);
});





test("other treasury movements post in either direction and employee expense advances stay analytic but non-recoverable", async () => {
  await invoke("GET","?resource=bootstrap");
  const employeeUid="EMPLOYEE-EXPENSE-20261202";
  write("users/"+employeeUid,{uid:employeeUid,fullName:"Employee Expense Test",username:"employee.expense",status:"active",role:"user"});

  const otherReceipt=await invoke("POST","",{action:"submitCash",movementType:"other",cashDirection:"in",date:"2026-12-02",amount:85,currency:"EGP",description:"Miscellaneous treasury receipt",cashAccountCode:"1110",offsetAccountCode:"4200"});
  assert.match(otherReceipt.documentNumber,/^RCPT-20261202-CASH[A-Z0-9]{32}$/);
  const otherReceiptPosted=await invoke("POST","",{action:"review",id:otherReceipt.id,decision:"approve",reason:"approve miscellaneous receipt"});
  assert.equal(otherReceiptPosted.status,"posted");
  const receiptJournal=read("journals/"+otherReceiptPosted.journalId);
  assert.ok(receiptJournal.lines.some(line=>line.accountCode==="1110"&&line.debit===85),"other incoming movement debits cash");
  assert.ok(receiptJournal.lines.some(line=>line.accountCode==="4200"&&line.credit===85),"other incoming movement credits the selected revenue account");

  const otherPayment=await invoke("POST","",{action:"submitCash",movementType:"other",cashDirection:"out",date:"2026-12-02",amount:35,currency:"EGP",description:"Miscellaneous treasury payment",cashAccountCode:"1110",offsetAccountCode:"6100"});
  assert.match(otherPayment.documentNumber,/^PAY-20261202-CASH[A-Z0-9]{32}$/);
  const otherPaymentPosted=await invoke("POST","",{action:"review",id:otherPayment.id,decision:"approve",reason:"approve miscellaneous payment"});
  assert.equal(otherPaymentPosted.status,"posted");
  const paymentJournal=read("journals/"+otherPaymentPosted.journalId);
  assert.ok(paymentJournal.lines.some(line=>line.accountCode==="6100"&&line.debit===35),"other outgoing movement debits the selected expense account");
  assert.ok(paymentJournal.lines.some(line=>line.accountCode==="1110"&&line.credit===35),"other outgoing movement credits cash");

  const expenseAdvance=await invoke("POST","",{action:"submitCash",movementType:"employee_advance_expense",date:"2026-12-02",amount:60,currency:"EGP",description:"Employee allowance expensed directly",employeeUid,cashAccountCode:"1110",offsetAccountCode:"6100"});
  const expensePosted=await invoke("POST","",{action:"review",id:expenseAdvance.id,decision:"approve",reason:"approve employee advance as expense"});
  assert.equal(expensePosted.status,"posted");
  const journal=read("journals/"+expensePosted.journalId);
  assert.ok(journal.lines.some(line=>line.accountCode==="6100"&&line.debit===60&&line.partyType==="employeeAdvance"&&line.partyId===employeeUid),"expense line keeps the employee analytic party");
  assert.ok(journal.lines.some(line=>line.accountCode==="1110"&&line.credit===60),"cash is credited for the expense advance");

  const record=read("employeeAdvanceRecords/"+employeeUid+"/"+expenseAdvance.id);
  assert.equal(record.isExpense,true);
  assert.equal(record.recoverable,false);
  assert.equal(record.expenseAccountCode,"6100");
  assert.equal(record.journalId,expensePosted.journalId);
  assert.ok(record.journalNumber,"the personal advance record links to the journal number");

  const listed=await invoke("POST","",{action:"listEmployeeAdvanceRecords",employeeUid});
  assert.ok(listed.items.some(item=>item.id===expenseAdvance.id&&item.isExpense===true),"the employee advance register returns the approved expense record");

  const recovery=await invoke("POST","",{action:"submitCash",movementType:"employee_advance_recovery",date:"2026-12-02",amount:10,currency:"EGP",description:"Attempted recovery from an expense advance",employeeUid,cashAccountCode:"1110"});
  await assert.rejects(invoke("POST","",{action:"review",id:recovery.id,decision:"approve",reason:"expense advance is not recoverable"}),/أكبر من رصيد السلفة/);
});



test("cash statement endpoint returns posted account journals and pending vouchers under cash permission", async () => {
  await invoke("GET","?resource=bootstrap");
  const pending=await invoke("POST","",{action:"submitCash",movementType:"other",cashDirection:"in",date:"2026-12-02",amount:91,currency:"EGP",description:"Cash statement pending sample",cashAccountCode:"1110",offsetAccountCode:"4200"});
  const pendingStatement=await invoke("GET","?resource=cashStatement&accountCode=1110");
  const pendingRow=pendingStatement.items.find(row=>row.doc&&row.doc.id===pending.id);
  assert.ok(pendingRow,"pending cash voucher appears in the cashier statement");
  assert.equal(pendingRow.pending,true);
  assert.equal(pendingRow.debit,91);
  assert.equal(pendingRow.credit,0);

  const posted=await invoke("POST","",{action:"review",id:pending.id,decision:"approve",reason:"post statement sample"});
  assert.equal(posted.status,"posted");
  const postedStatement=await invoke("GET","?resource=cashStatement&accountCode=1110");
  const postedRow=postedStatement.items.find(row=>row.journalId===posted.journalId);
  assert.ok(postedRow,"approved cash voucher is linked to its posted journal");
  assert.equal(postedRow.pending,false);
  assert.equal(postedRow.debit,91);
  assert.equal(postedRow.credit,0);
  assert.equal(postedRow.doc.id,pending.id);

   const legacyParty="CASH-STATEMENT-LEGACY-CUSTOMER";
   write("parties/"+legacyParty,{code:legacyParty,name:"Statement Legacy Customer",partyType:"customer",active:true});
   write("clients/"+legacyParty,{code:legacyParty,name:"Statement Legacy Customer",status:"active"});
   const periodOnlyId="PERIOD-ONLY-CASH-STATEMENT-3078";
   write("periods/2026-12/entries/"+periodOnlyId,{
    id:periodOnlyId,number:"OLD-CASH-3078",type:"journal",sourceType:"legacyImport",date:"2026-12-02",
    description:"Archived cash journal without a ledger row",status:"posted",
    lines:[
     {accountCode:"1110",debit:3078,credit:0,description:"Treasury opening / receipt"},
     {accountCode:"1210",debit:0,credit:3078,partyType:"customer",partyId:legacyParty,description:"Customer receivable"}
    ]
   });
   const historicalStatement=await invoke("GET","?resource=cashStatement&accountCode=1110");
   const historicalRow=historicalStatement.items.find(row=>row.journalId===periodOnlyId);
   assert.ok(historicalRow,"posted period journal appears even when its ledger index and cash document are absent");
   assert.equal(historicalRow.debit,3078);
   assert.equal(historicalRow.credit,0);
   assert.equal(historicalRow.doc.analyticPartyName,"Statement Legacy Customer");
   assert.equal(historicalRow.doc.analyticPartyType,"customer");

   await assert.rejects(
    invoke("GET","?resource=cashStatement&accountCode=6100",undefined,{hasPermission:()=>false,requirePermission:()=>{throw new Error("Permission denied");}}),
    /Permission denied/
  );
});

test("all cash and bank transfer postings remain balanced and synchronized with source documents", async () => {
  await invoke("GET","?resource=bootstrap");
  const movements = [
    {movementType:"other_receipt",amount:125.50,offsetAccountCode:"4200",description:"Other cash receipt transfer audit"},
    {movementType:"other_payment",amount:65.25,offsetAccountCode:"6100",description:"Other cash payment transfer audit"},
    {movementType:"tax_payment",amount:40,taxAccountCode:"2110",description:"VAT payment audit"},
    {movementType:"tax_payment",amount:25,taxAccountCode:"2120",description:"Withholding tax payment audit"},
    {movementType:"vat_refund",amount:15,description:"VAT refund audit"},
    {movementType:"cash_to_bank",amount:200,bankAccountCode:"1120",description:"Cash deposited to bank transfer audit"},
    {movementType:"bank_to_cash",amount:150,bankAccountCode:"1120",description:"Bank withdrawal to cash transfer audit"}
  ];
  for (const movement of movements) {
    const submitted=await invoke("POST","",{action:"submitCash",date:"2026-11-19",currency:"EGP",cashAccountCode:"1110",...movement});
    assert.equal(submitted.status,"pending_review",movement.movementType+" must first enter review");
    assert.ok(read("reviewQueue/"+submitted.id),"every cash movement must have a queue record");
    const approved=await invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"transfer workflow test"});
    assert.equal(approved.status,"posted",movement.movementType+" must be posted after approval");
    const document=read("documents/"+submitted.id),journal=read("journals/"+approved.journalId);
    assert.equal(document.status,"posted");
    assert.equal(document.journalId,approved.journalId);
    assert.equal(read("reviewQueue/"+submitted.id),null,"posted source document must leave the review queue");
    assert.equal(read("sourceLocks/cash_"+submitted.id).journalId,approved.journalId,"posted transfer must have one source lock");
    const debit=journal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0);
    const credit=journal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0);
    assert.equal(Math.round(debit*100),Math.round(credit*100),movement.movementType+" journal must balance to the cent");
    assert.equal(Math.round(debit*100),Math.round(Number(movement.amount)*100));
    if(movement.movementType==="tax_payment"){
      assert.ok(journal.lines.some(line=>line.accountCode===movement.taxAccountCode&&line.debit===movement.amount),"tax payment must debit its selected liability account");
      assert.ok(journal.lines.some(line=>line.accountCode==="1110"&&line.credit===movement.amount),"tax payment must credit treasury");
    }
    if(movement.movementType==="vat_refund"){
      assert.ok(journal.lines.some(line=>line.accountCode==="1110"&&line.debit===movement.amount),"VAT refund must debit treasury");
      assert.ok(journal.lines.some(line=>line.accountCode==="1410"&&line.credit===movement.amount),"VAT refund must credit input VAT");
    }
  }

  const imported=await invoke("POST","",{action:"submitBankImport",bankAccountCode:"1120",fileName:"bank-transfer-audit.csv",rows:[
    {date:"2026-11-19",amount:88.75,direction:"in",description:"Bank statement interest audit",reference:"BANK-AUDIT-20261119-01"}
  ]});
  assert.equal(imported.rows,1);
  const bankDocument=Object.values(read("documents")||{}).find(doc=>doc&&doc.importId===imported.importId);
  assert.ok(bankDocument,"imported bank row must create a source document");
  assert.equal(bankDocument.status,"pending_review");
  assert.ok(read("reviewQueue/"+bankDocument.id),"imported bank row must enter review");
  await invoke("POST","",{action:"setBankOffset",id:bankDocument.id,offsetAccountCode:"4200"});
  const bankApproved=await invoke("POST","",{action:"review",id:bankDocument.id,decision:"approve",reason:"bank import reconciliation test"});
  assert.equal(bankApproved.status,"posted");
  const bankJournal=read("journals/"+bankApproved.journalId);
  assert.ok(bankJournal.lines.some(line=>line.accountCode==="1120"&&line.debit===88.75),"bank receipt increases the bank asset account");
  assert.ok(bankJournal.lines.some(line=>line.accountCode==="4200"&&line.credit===88.75),"bank receipt credits the selected offset account");
  assert.equal(read("documents/"+bankDocument.id).status,"posted");
  assert.equal(read("reviewQueue/"+bankDocument.id),null);
  assert.equal(read("sourceLocks/bankLine_"+bankDocument.id).journalId,bankApproved.journalId);
  assert.equal(Math.round(bankJournal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0)*100),Math.round(bankJournal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0)*100));
});

test("manual journal analytical party follows the selected control account and employee subledger", async () => {
  await invoke("GET","?resource=bootstrap");
  const employeeUid="EMPLOYEE-ANALYTIC-JOURNAL-TEST";
  write("users/"+employeeUid,{uid:employeeUid,status:"active",role:"user",fullName:"Employee Analytic Test"});
  assert.equal(read("chartOfAccounts/1220").subledgerType,"employeeCustody");

  const draft=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-20",description:"Employee custody analytic journal",
    lines:[
      {accountCode:"1220",debit:500,credit:0,partyId:employeeUid,description:"Employee custody"},
      {accountCode:"1110",debit:0,credit:500,description:"Cash"}
    ]
  });
  assert.equal(draft.status,"pending_review");
  const initial=read("documents/"+draft.id);
  assert.equal(initial.lines[0].partyType,"employeeCustody","the server derives the analytic party type from account 1220");

  const updated=await invoke("POST","",{
    action:"updateReviewJournal",id:draft.id,
    journal:{description:"Employee custody analytic journal — corrected"},
    lines:[
      {accountCode:"1220",debit:500,credit:0,partyId:employeeUid,partyType:"customer",description:"Employee custody"},
      {accountCode:"1110",debit:0,credit:500,description:"Cash"}
    ]
  });
  assert.deepEqual(updated.errors,[]);
  assert.equal(read("documents/"+draft.id+"/lines/0/partyType"),"employeeCustody","review edits cannot route account 1220 to a customer ledger");

  const approved=await invoke("POST","",{action:"review",id:draft.id,decision:"approve",reason:"Approve employee analytic test"});
  assert.equal(approved.status,"posted");
  const ledgerPath="partyLedger/employeeCustody/"+employeeUid+"/2026-11/"+draft.id+"_1";
  assert.equal(read(ledgerPath).debit,500,"the approved entry is written to the employee custody subledger");
  assert.equal(read("partyLedger/customer/"+employeeUid+"/2026-11/"+draft.id+"_1"),null,"the same row must not be written to the customer subledger");

  const missing=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-20",description:"Missing employee analytic party",
    lines:[
      {accountCode:"1220",debit:25,credit:0,description:"Missing employee"},
      {accountCode:"1110",debit:0,credit:25,description:"Cash"}
    ]
  });
  assert.equal(missing.status,"needs_correction");
  assert.ok(missing.errors.some(error=>error.includes("الموظف صاحب العهدة")));
});

test("manual journal header retains check, invoice and document numbers through review and posting", async () => {
  await invoke("GET","?resource=bootstrap");
  const submitted=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-20",description:"Header reference data test",
    reference:"HDR-REF-01",checkNumber:"CHK-2026-001",invoiceNumber:"INV-2026-002",
    documentNumber:"DOC-2026-003",
    lines:[
      {accountCode:"6100",debit:90,credit:0,description:"Expense"},
      {accountCode:"1110",debit:0,credit:90,description:"Cash"}
    ]
  });
  assert.equal(submitted.status,"pending_review");
  assert.equal(read("documents/"+submitted.id+"/checkNumber"),"CHK-2026-001");
  assert.equal(read("documents/"+submitted.id+"/invoiceNumber"),"INV-2026-002");
  assert.equal(read("documents/"+submitted.id+"/documentNumber"),"DOC-2026-003");
  const edited=await invoke("POST","",{action:"updateReviewJournal",id:submitted.id,
    journal:{checkNumber:"CHK-UPDATED-01",invoiceNumber:"INV-UPDATED-02",documentNumber:"DOC-UPDATED-03"}});
  assert.equal(edited.status,"pending_review");
  assert.equal(read("documents/"+submitted.id+"/checkNumber"),"CHK-UPDATED-01");
  assert.equal(read("documents/"+submitted.id+"/invoiceNumber"),"INV-UPDATED-02");
  assert.equal(read("documents/"+submitted.id+"/documentNumber"),"DOC-UPDATED-03");
  const approved=await invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"Header reference data test"});
  assert.equal(approved.status,"posted");
  const posted=read("journals/"+submitted.id);
  assert.equal(posted.checkNumber,"CHK-UPDATED-01");
  assert.equal(posted.invoiceNumber,"INV-UPDATED-02");
  assert.equal(posted.documentNumber,"DOC-UPDATED-03");
  assert.equal(read("ledger/6100/2026-11/"+submitted.id+"_1").checkNumber,"CHK-UPDATED-01");
  assert.equal(read("ledger/6100/2026-11/"+submitted.id+"_1").invoiceNumber,"INV-UPDATED-02");
  assert.equal(read("ledger/6100/2026-11/"+submitted.id+"_1").documentNumber,"DOC-UPDATED-03");
});

test("manual journal receives a unique number and carries it through posting indexes", async () => {
  await invoke("GET","?resource=bootstrap");
  const submitted=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-20",
    description:"Journal numbering integrity test",
    reference:"NUMBER-TEST-01",
    currency:"EGP",
    lines:[
      {accountCode:"6100",debit:75,credit:0,description:"Expense test"},
      {accountCode:"1110",debit:0,credit:75,description:"Cash test"}
    ]
  });
  assert.equal(submitted.status,"pending_review");
  const draft=read("documents/"+submitted.id);
  assert.match(draft.number,/^JE-202611-[A-Z0-9]{32}$/);
  const posted=await invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"journal number test"});
  assert.equal(posted.status,"posted");
  const journal=read("journals/"+submitted.id);
  assert.equal(journal.number,draft.number);
  assert.equal(read("periods/2026-11/entries/"+submitted.id).number,draft.number);
  assert.equal(read("documents/"+submitted.id).journalNumber,draft.number);
  assert.equal(read("ledger/6100/2026-11/"+submitted.id+"_1").journalNumber,draft.number);
  assert.equal(read("ledger/1110/2026-11/"+submitted.id+"_2").journalNumber,draft.number);
});

test("journal list repairs legacy posted journals without numbers across report indexes", async () => {
  await invoke("GET","?resource=bootstrap");
  const journalId="LEGACY-JOURNAL-NUMBER-TEST";
  const journal={
    id:journalId,type:"journal",date:"2026-11-07",description:"Legacy journal",status:"posted",
    lines:[
      {accountCode:"6100",debit:42,credit:0,description:"Legacy expense"},
      {accountCode:"1110",debit:0,credit:42,description:"Legacy cash"}
    ]
  };
  write("journals/"+journalId,journal);
  write("documents/"+journalId,{id:journalId,type:"journal",status:"posted"});
  const pendingId="LEGACY-PENDING-JOURNAL-TEST";
  write("documents/"+pendingId,{id:pendingId,type:"journal",date:"2026-11-18",status:"pending_review"});
  write("reviewQueue/"+pendingId,{id:pendingId,type:"journal",status:"pending_review"});
  write("periods/2026-11/entries/"+journalId,journal);
  write("ledger/6100/2026-11/"+journalId+"_1",{journalId,accountCode:"6100",debit:42,credit:0});
  write("ledger/1110/2026-11/"+journalId+"_2",{journalId,accountCode:"1110",debit:0,credit:42});
  const result=await invoke("GET","?resource=journals");
  const number=result.items[journalId].number;
  assert.match(number,/^JE-202611-[A-Z0-9]{32}$/);
  assert.equal(read("journals/"+journalId+"/number"),number);
  assert.equal(read("documents/"+journalId+"/number"),number);
  assert.equal(read("periods/2026-11/entries/"+journalId+"/number"),number);
  assert.equal(read("ledger/6100/2026-11/"+journalId+"_1/journalNumber"),number);
  assert.equal(read("ledger/1110/2026-11/"+journalId+"_2/journalNumber"),number);
  assert.match(read("documents/"+pendingId+"/number"),/^JE-202611-[A-Z0-9]{32}$/);
  assert.equal(read("reviewQueue/"+pendingId+"/number"),read("documents/"+pendingId+"/number"));
});

test("review inbox backfills journal numbers and reconstructs amount and details from legacy documents", async () => {
  await invoke("GET","?resource=bootstrap");
  const journalId="REVIEW-ONLY-LEGACY-JOURNAL";
  write("documents/"+journalId,{
    id:journalId,type:"journal",date:"2026-11-19",status:"pending_review",
    description:"شراء خامات تشغيل للخط الأول",reference:"INV-RAW-104",projectCode:"PRJ-01",
    currency:"EGP",createdByName:"محاسب التكاليف",
    lines:[{accountCode:"6100",debit:1250.75,credit:0},{accountCode:"1110",debit:0,credit:1250.75}]
  });
  write("reviewQueue/"+journalId,{id:journalId,type:"journal",date:"2026-11-19",status:"pending_review",title:journalId,total:0});
  const result=await invoke("GET","?resource=review");
  const item=result.items[journalId];
  assert.match(item.number,/^JE-202611-[A-Z0-9]{32}$/);
  assert.equal(read("documents/"+journalId+"/number"),item.number);
  assert.equal(read("reviewQueue/"+journalId+"/number"),item.number);
  assert.equal(item.title,"قيد رقم "+item.number);
  assert.equal(item.total,1250.75,"journal amount is derived from debit when summary total is missing");
  assert.equal(item.description,"شراء خامات تشغيل للخط الأول");
  assert.equal(item.reference,"INV-RAW-104");
  assert.equal(item.projectCode,"PRJ-01");
  assert.equal(item.createdByName,"محاسب التكاليف");
  assert.equal(item.currency,"EGP");
  assert.equal(item.lineCount,2);
});

test("period report returns selected-period activity and cumulative balances separately", async () => {
  write("settings/accountingStartMonth","2026-10");
  write("periods/2026-10/entries/opening",{id:"OPENING",date:"2026-10-01",status:"posted",lines:[{accountCode:"1110",debit:1000,credit:0}]});
  write("periods/2026-11/entries/november",{id:"NOV",date:"2026-11-10",status:"posted",lines:[{accountCode:"6100",debit:100,credit:0}]});
  write("journals/NOV",{id:"NOV",date:"2026-11-10",status:"posted",lines:[{accountCode:"6100",debit:100,credit:0}]});
  write("ledger/6100/2026-11/NOV_1",{journalId:"NOV",accountCode:"6100",debit:100,credit:0});
  write("periods/2026-12/entries/december",{id:"DEC",date:"2026-12-10",status:"posted",lines:[{accountCode:"1110",debit:200,credit:0}]});
  const report=await invoke("GET","?resource=periods&from=2026-11&to=2026-12");
  assert.deepEqual(report.months,["2026-11","2026-12"]);
  assert.deepEqual(Object.keys(report.entries),["2026-11","2026-12"]);
  assert.deepEqual(Object.keys(report.balanceEntries),["2026-10","2026-11","2026-12"]);
  assert.equal(report.accountingStartMonth,"2026-10");
  assert.equal(report.balanceEntries["2026-10"].opening.lines[0].debit,1000);
  assert.equal(report.entries["2026-11"].november.lines[0].debit,100);
  assert.match(report.entries["2026-11"].november.number,/^JE-202611-[A-Z0-9]{32}$/);
  assert.equal(read("periods/2026-11/entries/NOV/number"),report.entries["2026-11"].november.number,"legacy period aliases are migrated to the canonical journal ID");
  assert.equal(read("journals/NOV/number"),report.entries["2026-11"].november.number);
  assert.equal(read("ledger/6100/2026-11/NOV_1/journalNumber"),report.entries["2026-11"].november.number);
});

test("foreign-currency posting is blocked until exchange rates and revaluation exist", async () => {
  await assert.rejects(
    invoke("POST","",{
      action:"submitJournal",date:"2026-11-18",description:"USD manual journal",currency:"USD",
      lines:[{accountCode:"6100",debit:100,credit:0},{accountCode:"1110",debit:0,credit:100}]
    }),
    /عملات/
  );
  await assert.rejects(
    invoke("POST","",{action:"submitCash",movementType:"other_payment",date:"2026-11-18",amount:100,currency:"USD",cashAccountCode:"1110",offsetAccountCode:"6100",description:"USD cash payment"}),
    /عملات/
  );
  const foreignInvoice=await invoke("POST","",{action:"submitInvoice",type:"purchase",date:"2026-11-18",number:"PUR-USD-TEST",partyId:"VENDOR-001",partyName:"Supplier Test",currency:"USD",taxRate:0,lines:[{description:"Foreign currency item",kind:"stock",itemCode:"ITEM-001",quantity:1,unitPrice:10}]});
  assert.equal(foreignInvoice.status,"pending_review","foreign-currency invoices are queued but blocked from posting until corrected");
  assert.ok(read("documents/"+foreignInvoice.id).errors.some(x=>x.includes("عملة أجنبية")));
  assert.ok(read("reviewQueue/"+foreignInvoice.id));
  assert.equal(read("documents/"+foreignInvoice.id).currency,"USD","original invoice currency is preserved until the user deliberately converts it");
});


test("first accounting start month migration preserves the earliest existing posted journal", async () => {
  write("settings/accountingStartMonth",null);
  write("journals/OLD-POSTED",{id:"OLD-POSTED",date:"2026-08-14",status:"posted",lines:[]});
  write("journals/PENDING",{id:"PENDING",date:"2026-07-01",status:"pending_review",lines:[]});
  await invoke("GET","?resource=bootstrap");
  assert.equal(read("settings/accountingStartMonth"),"2026-08","the first period includes all existing posted financial history");
});


test("master records support editing, safe code changes and protected deletion", async () => {
  const itemCode="ITEM-CRUD-TEST";
  await invoke("POST","",{action:"saveMaster",kind:"items",item:{code:itemCode,name:"Before edit",itemType:"stock",unit:"piece",warehouseCode:"default"}});
  assert.equal(read("items/"+itemCode).name,"Before edit");

  await invoke("POST","",{action:"saveMaster",kind:"items",originalCode:itemCode,item:{code:itemCode,name:"After edit",itemType:"stock",unit:"piece",warehouseCode:"default"}});
  assert.equal(read("items/"+itemCode).name,"After edit","editing a master record preserves its key and updates the data");

  write("documents/CRUD-ITEM-REFERENCE",{id:"CRUD-ITEM-REFERENCE",type:"invoice",lines:[{itemCode}]});
  await assert.rejects(
    invoke("POST","",{action:"saveMaster",kind:"items",originalCode:itemCode,item:{code:"ITEM-CRUD-RENAMED",name:"Renamed item",itemType:"stock",unit:"piece",warehouseCode:"default"}}),
    /لا يمكن تغيير الكود/
  );
  assert.ok(read("items/"+itemCode),"the original code remains available when historical documents reference it");
  assert.equal(read("items/ITEM-CRUD-RENAMED"),null,"a blocked code migration does not create a second item");

  const deleted=await invoke("POST","",{action:"deleteMaster",kind:"items",code:itemCode});
  assert.equal(deleted.deactivated,true,"a referenced item is deactivated instead of being physically deleted");
  assert.equal(read("items/"+itemCode).active,false);
  assert.equal(read("documents/CRUD-ITEM-REFERENCE").lines[0].itemCode,itemCode,"historical invoice references remain intact");

  await invoke("POST","",{action:"saveMaster",kind:"warehouses",item:{code:"WH-CRUD-UNUSED",name:"Unused warehouse"}});
  const removed=await invoke("POST","",{action:"deleteMaster",kind:"warehouses",code:"WH-CRUD-UNUSED"});
  assert.equal(removed.deleted,true,"an unused master record can be deleted");
  assert.equal(read("warehouses/WH-CRUD-UNUSED"),null);

  write("clients/CUS-CRUD-OLD",{code:"CUS-CRUD-OLD",name:"Old customer",partyType:"customer"});
  const changedParty=await invoke("POST","",{action:"saveMaster",kind:"parties",permissionModule:"master",originalCode:"CUS-CRUD-OLD",item:{code:"CUS-CRUD-NEW",name:"Updated customer",partyType:"customer"}});
  assert.equal(changedParty.item.code,"CUS-CRUD-NEW");
  assert.equal(read("clients/CUS-CRUD-OLD"),null,"the old CRM key is removed after a safe unused code change");
  assert.equal(read("clients/CUS-CRUD-NEW").name,"Updated customer");
  assert.equal(read("parties/CUS-CRUD-NEW").partyType,"customer","the finance party directory is updated together with the CRM record");

  write("projects/PRJ-CRUD-REFERENCE",{code:"PRJ-CRUD-REFERENCE",clientCodes:["CUS-CRUD-NEW"],events:{}});
  const partyDelete=await invoke("POST","",{action:"deleteMaster",kind:"parties",permissionModule:"master",code:"CUS-CRUD-NEW"});
  assert.equal(partyDelete.deactivated,true,"customer records referenced by projects are deactivated, not erased");
  assert.equal(read("clients/CUS-CRUD-NEW").active,false);
  assert.equal(read("projects/PRJ-CRUD-REFERENCE").clientCodes[0],"CUS-CRUD-NEW");
});


test("master imports upsert by code, keep blank columns unchanged and report no-op rows", async () => {
  write("costCenters/CC-UPSERT-01",{code:"CC-UPSERT-01",name:"Old Center",projectCode:"PRJ-OLD",active:false,createdAt:123});
  const updated = await invoke("POST","",{action:"importMasters",kind:"costCenters",rows:[{code:"CC-UPSERT-01",name:"New Center",projectCode:""}]});
  assert.equal(updated.updated,1);
  assert.equal(read("costCenters/CC-UPSERT-01").name,"New Center");
  assert.equal(read("costCenters/CC-UPSERT-01").projectCode,"PRJ-OLD","empty Excel columns preserve existing values");
  assert.equal(read("costCenters/CC-UPSERT-01").active,false,"existing inactive status is preserved");
  assert.equal(read("costCenters/CC-UPSERT-01").createdAt,123,"original creation metadata is preserved");
  const unchanged = await invoke("POST","",{action:"importMasters",kind:"costCenters",rows:[{code:"CC-UPSERT-01",name:"New Center",projectCode:""}]});
  assert.equal(unchanged.unchanged,1,"identical re-imports are counted but do not replace the record");
});

test("bulk master deletion deletes unused records and deactivates referenced records", async () => {
  write("items/BULK-DELETE-UNUSED",{code:"BULK-DELETE-UNUSED",name:"Unused item",itemType:"stock",active:true});
  write("items/BULK-DELETE-USED",{code:"BULK-DELETE-USED",name:"Used item",itemType:"stock",active:true});
  write("documents/BULK-DELETE-REFERENCE",{id:"BULK-DELETE-REFERENCE",type:"invoice",lines:[{itemCode:"BULK-DELETE-USED"}]});
  const result = await invoke("POST","",{action:"deleteMasters",kind:"items",codes:["BULK-DELETE-UNUSED","BULK-DELETE-USED"]});
  assert.equal(result.deleted,1);
  assert.equal(result.deactivated,1);
  assert.equal(result.failed,0);
  assert.equal(read("items/BULK-DELETE-UNUSED"),null,"unused records are physically removed");
  assert.equal(read("items/BULK-DELETE-USED").active,false,"referenced records are deactivated safely");
  assert.equal(read("documents/BULK-DELETE-REFERENCE").lines[0].itemCode,"BULK-DELETE-USED","historical document references are retained");
});

test("master permission cannot be used to edit or delete financial master records", async () => {
  write("items/SECURE-ITEM-001",{code:"SECURE-ITEM-001",name:"Protected item",itemType:"stock",active:true});
  const userProfile={uid:"test-user",role:"user",status:"active",fullName:"Master Data Test"};
  const userClaims={sub:userProfile.uid};
  const userPermissions={master:{add:true,edit:true,delete:true}};
  const userHasPermission=(_profile,moduleName,action)=>userPermissions[moduleName]?.[action]===true;
  const userRequirePermission=(_profile,moduleName,action)=>{
    if(!userHasPermission(_profile,moduleName,action))throw new Error("Permission denied: "+moduleName+"."+action+".");
  };
  const invokeAsUser=(method,path,body)=>invoke(method,path,body,{
    profile:userProfile,claims:userClaims,hasPermission:userHasPermission,requirePermission:userRequirePermission
  });
  await assert.rejects(
    invokeAsUser("POST","",{action:"saveMaster",kind:"items",permissionModule:"master",item:{code:"SECURE-ITEM-002",name:"Unauthorized item",itemType:"stock"}}),
    /Permission denied: financial_inventory.add/
  );
  await assert.rejects(
    invokeAsUser("POST","",{action:"deleteMaster",kind:"items",permissionModule:"master",code:"SECURE-ITEM-001"}),
    /Permission denied: financial_inventory.delete/
  );
  assert.ok(read("items/SECURE-ITEM-001"),"the protected financial master record must remain untouched");

  const party=await invokeAsUser("POST","",{action:"saveMaster",kind:"parties",permissionModule:"master",item:{code:"PERMITTED-CLIENT-001",name:"Permitted customer",partyType:"customer"}});
  assert.equal(party.success,true,"the master permission is still valid for customer/supplier records");
  assert.equal(read("clients/PERMITTED-CLIENT-001").name,"Permitted customer");
  const deleted=await invokeAsUser("POST","",{action:"deleteMaster",kind:"parties",permissionModule:"master",code:"PERMITTED-CLIENT-001"});
  assert.equal(deleted.deleted,true,"the master permission can delete an unused customer/supplier record");
});


test("invoice delegation and return use scoped RTDB writes and return-to-review queue is preserved", async () => {
  const invoiceId = "INV-DELEGATION-SCOPED-01";
  const assigneeUid = "finance-assignee-01";
  const ownerUid = claims.sub;
  const rootPatchCount = adminPatchRootCalls.length;
  write("chartOfAccounts/6100", {code:"6100",name:"مصروفات تشغيل",type:"expense",nature:"debit",active:true});
  write("parties/VENDOR-DELEGATION-01", {code:"VENDOR-DELEGATION-01",name:"Supplier Delegation",partyType:"vendor",active:true});
  write("users/" + assigneeUid, {uid:assigneeUid,status:"active",fullName:"Finance Assignee"});
  write("documents/" + invoiceId, {
    id:invoiceId,type:"invoice",invoiceType:"purchase",status:"draft",createdBy:ownerUid,
    createdByName:"Finance Test",number:"PUR-DELEGATION-01",date:"2026-11-19",
    partyId:"VENDOR-DELEGATION-01",partyName:"Supplier Delegation",currency:"EGP",
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]
  });

  const assigned = await invoke("POST","",{
    action:"assignInvoice",invoiceId,assigneeUid,instruction:"استكمال تصنيف بنود الفاتورة"
  });
  assert.equal(assigned.success,true);
  assert.equal(assigned.status,"assigned");
  assert.equal(read("documents/" + invoiceId).status,"assigned");
  assert.equal(read("documents/" + invoiceId).assignedTo,assigneeUid);
  assert.equal(read("assignments/" + assigneeUid + "/" + assigned.assignmentId).status,"open");
  assert.equal(read("tasks/" + assigneeUid + "/" + assigned.taskId).kind,"financialAssignment");
  assert.equal(read("cashCustodyNotifications/" + assigneeUid + "/" + assigned.assignmentId).type,"financialAssignment");
  assert.equal(read("sentAssignments/" + ownerUid + "/" + assigned.assignmentId).status,"open","the sender's outgoing transfer is stored separately from the assignee inbox");
  const senderTransferList=await invoke("GET","?resource=assignments");
  assert.equal(senderTransferList.sentItems[0].id,assigned.assignmentId,"the creator can see the transfer in their outgoing transfers list");
  assert.ok(adminPatchRootAtCalls.some(call=>call.path==="tasks"));
  assert.ok(adminPatchRootAtCalls.some(call=>call.path==="cashCustodyNotifications"));
  assert.equal(adminPatchRootCalls.length,rootPatchCount,"assignment must not PATCH the RTDB root");

  const assigneeProfile={uid:assigneeUid,role:"user",status:"active",fullName:"Finance Assignee"};
  const completed = await invoke("POST","",{
    action:"completeInvoiceAssignment",assignmentId:assigned.assignmentId,
    lines:[{index:0,kind:"service",accountCode:"6100"}]
  },{profile:assigneeProfile,claims:{sub:assigneeUid}});
  assert.equal(completed.success,true);
  assert.equal(completed.status,"returned_to_creator");
  assert.equal(read("documents/" + invoiceId).status,"returned_to_creator");
  assert.equal(read("documents/" + invoiceId).assignedTo,null);
  assert.equal(read("documents/" + invoiceId).lines[0].accountCode,"6100");
  assert.equal(read("assignments/" + assigneeUid + "/" + assigned.assignmentId).status,"completed");
  const returnedTaskId=read("documents/" + invoiceId).returnedTaskId;
  assert.equal(read("tasks/" + ownerUid + "/" + returnedTaskId).kind,"financialAssignmentReturned");
  assert.equal(read("cashCustodyNotifications/" + ownerUid + "/" + returnedTaskId).type,"financialAssignmentReturned");
  assert.equal(read("sentAssignments/" + ownerUid + "/" + assigned.assignmentId).status,"returned_to_creator","returned work remains visible in the creator's sent transfers");
  assert.equal(adminPatchRootCalls.length,rootPatchCount,"returning the invoice must not PATCH the RTDB root");

  const resubmitted = await invoke("POST","",{
    action:"submitInvoice",id:invoiceId,type:"purchase",date:"2026-11-19",
    number:"PUR-DELEGATION-01",partyId:"VENDOR-DELEGATION-01",partyName:"Supplier Delegation",
    currency:"EGP",taxRate:0,taxAmount:0,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]
  });
  assert.equal(resubmitted.status,"pending_review");
  assert.equal(read("documents/" + invoiceId).status,"pending_review");
  assert.ok(read("reviewQueue/" + invoiceId),"resubmitted invoice must reappear in the review queue");
  assert.equal(read("tasks/" + ownerUid + "/" + returnedTaskId + "/status"),"completed");
  assert.equal(read("sentAssignments/" + ownerUid + "/" + assigned.assignmentId).status,"sent_for_review","a creator resubmission updates the outgoing transfer status");
  assert.equal(adminPatchRootCalls.length,rootPatchCount,"invoice resubmission must not PATCH the RTDB root");
});

test("delegated invoice can be sent straight to review and notifies every user with review approval rights", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid=claims.sub,assigneeUid="FIN-DIRECT-REVIEW-ASSIGNEE",reviewerUid="FIN-DIRECT-REVIEWER";
  write("users/"+assigneeUid,{uid:assigneeUid,status:"active",role:"user",fullName:"Assignee"});
  write("users/"+reviewerUid,{uid:reviewerUid,status:"active",role:"user",fullName:"Reviewer",permissions:{financial_review:{approve:true}}});
  write("parties/FIN-DIRECT-REVIEW-VENDOR",{code:"FIN-DIRECT-REVIEW-VENDOR",name:"Review Supplier",partyType:"vendor",active:true});
  write("chartOfAccounts/6100",{code:"6100",name:"مصروفات تشغيل",type:"expense",nature:"debit",active:true});
  const invoiceId="INV-DIRECT-REVIEW-001";
  write("documents/"+invoiceId,{
    id:invoiceId,type:"invoice",invoiceType:"purchase",status:"draft",createdBy:ownerUid,createdByName:"Owner",
    number:"PUR-DIRECT-REVIEW-001",date:"2026-11-19",partyId:"FIN-DIRECT-REVIEW-VENDOR",
    partyName:"Review Supplier",currency:"EGP",taxRate:0,taxAmount:0,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:125}]
  });
  const assigned=await invoke("POST","",{action:"assignInvoice",invoiceId,assigneeUid,instruction:"راجع التصنيف"});
  const reviewerPermissions=(user,moduleId,action)=>moduleId==="financial_review"&&(action==="view"||action==="approve")&&user.uid===reviewerUid;
  const completed=await invoke("POST","",{
    action:"completeInvoiceAssignment",assignmentId:assigned.assignmentId,decision:"submit_for_review",
    lines:[{index:0,kind:"service",accountCode:"6100"}]
  },{profile:{uid:assigneeUid,role:"user",status:"active",fullName:"Assignee"},claims:{sub:assigneeUid},hasPermission:reviewerPermissions});
  assert.equal(completed.success,true);
  assert.equal(completed.status,"pending_review");
  assert.equal(completed.reviewersNotified,1);
  assert.equal(read("documents/"+invoiceId).status,"pending_review");
  assert.ok(read("reviewQueue/"+invoiceId),"the submitted delegated invoice enters the approval queue");
  assert.equal(read("assignments/"+assigneeUid+"/"+assigned.assignmentId).status,"completed");
  assert.equal(read("sentAssignments/"+ownerUid+"/"+assigned.assignmentId).status,"sent_for_review");
  assert.equal(read("tasks/"+assigneeUid+"/"+assigned.taskId+"/status"),"completed");
  const reviewerNotification=Object.values(read("cashCustodyNotifications/"+reviewerUid)||{}).find(item=>item&&item.type==="financialReviewRequired");
  assert.ok(reviewerNotification,"the authorized reviewer receives an in-app approval notification");
  assert.equal(reviewerNotification.invoiceId,invoiceId);
  assert.equal(reviewerNotification.read,false);
  assert.equal(completed.pushNotifications[0].recipientUid,reviewerUid,"the same reviewer is included in push delivery");
  const reviewList=await invoke("GET","?resource=review");
  assert.ok(reviewList.items[invoiceId]||reviewList.items.find?.(item=>item.id===invoiceId),"the submitted invoice is present in the review resource");
});

test("finance endpoints request screen-specific permission scopes", async () => {
  const seen=[];
  const requireScoped=(requestProfile,moduleId,action)=>{
    seen.push([moduleId,action]);
    if(moduleId!=="financial_assignments"||action!=="add")throw new Error("wrong permission scope: "+moduleId+"."+action);
    return true;
  };
  write("documents/INV-PERMISSION-SCOPE",{id:"INV-PERMISSION-SCOPE",type:"invoice",status:"draft",createdBy:claims.sub});
  write("users/finance-assignee-permission",{uid:"finance-assignee-permission",status:"active"});
  const result=await invoke("POST","",{
    action:"assignInvoice",invoiceId:"INV-PERMISSION-SCOPE",assigneeUid:"finance-assignee-permission"
  },{requirePermission:requireScoped});
  assert.equal(result.status,"assigned");
  assert.deepEqual(seen[0],["financial_assignments","add"]);
});


function assertNoOverlappingPaths(updates){
  const paths=Object.keys(updates||{});
  for(let i=0;i<paths.length;i++)for(let j=0;j<paths.length;j++){
    if(i!==j&&paths[j].startsWith(paths[i]+"/")){
      assert.fail("Overlapping Firebase PATCH paths: "+paths[i]+" and "+paths[j]);
    }
  }
}

test("forwarded invoices preserve full details and attachments through a multi-user chain before review", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid=claims.sub,firstUid="FIN-FORWARD-FIRST",secondUid="FIN-FORWARD-SECOND",thirdUid="FIN-FORWARD-THIRD",reviewerUid="FIN-FORWARD-REVIEWER";
  const invoiceId="INV-FORWARD-CHAIN-001";
  write("users/"+firstUid,{uid:firstUid,status:"active",role:"user",fullName:"First Assignee"});
  write("users/"+secondUid,{uid:secondUid,status:"active",role:"user",fullName:"Second Assignee"});
  write("users/"+thirdUid,{uid:thirdUid,status:"active",role:"user",fullName:"Third Assignee"});
  write("users/"+reviewerUid,{uid:reviewerUid,status:"active",role:"user",fullName:"Reviewer",permissions:{financial_review:{view:true,approve:true,edit:true}}});
  write("parties/FIN-FORWARD-VENDOR",{code:"FIN-FORWARD-VENDOR",name:"Forward Supplier",partyType:"vendor",active:true});
  write("chartOfAccounts/6100",{code:"6100",name:"مصروفات تشغيل",type:"expense",nature:"debit",active:true});
  write("documents/"+invoiceId,{
    id:invoiceId,type:"invoice",invoiceType:"purchase",status:"draft",createdBy:ownerUid,createdByName:"Owner",
    number:"13672",date:"2026-11-19",partyId:"FIN-FORWARD-VENDOR",partyName:"Forward Supplier",
    currency:"EGP",taxCode:"",taxRate:14,taxAmount:"",discount:0,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100,discount:0}],
    attachments:{"ATT-FORWARD-01":{id:"ATT-FORWARD-01",fileName:"13672.pdf",mimeType:"application/pdf",size:4096}}
  });

  const assigned=await invoke("POST","",{action:"assignInvoice",invoiceId,assigneeUid:firstUid,instruction:"استكمال بيانات الفاتورة"});
  assert.equal(assigned.status,"assigned");

  const forwardPatchStart=adminPatchCalls.length;
  const forwarded=await invoke("POST","",{
    action:"forwardInvoiceAssignment",assignmentId:assigned.assignmentId,nextAssigneeUid:secondUid,
    instruction:"مراجعة الضريبة واستكمال البيانات",
    invoice:{invoiceType:"purchase",date:"2026-11-19",number:"13672",partyId:"FIN-FORWARD-VENDOR",partyName:"Forward Supplier",partyTaxNumber:"329566725",currency:"EGP",taxCode:"",taxRate:14,taxAmount:"",discount:0,projectCode:""}
  },{
    profile:{uid:firstUid,role:"user",status:"active",fullName:"First Assignee"},
    claims:{sub:firstUid}
  });
  assert.equal(forwarded.status,"assigned");
  const nextAssignmentId=forwarded.nextAssignmentId;
  const currentInvoice=read("documents/"+invoiceId);
  assert.equal(currentInvoice.assignedTo,secondUid);
  assert.equal(currentInvoice.number,"13672");
  assert.equal(currentInvoice.partyTaxNumber,"329566725");
  assert.equal(currentInvoice.attachments["ATT-FORWARD-01"].fileName,"13672.pdf","the original attachment metadata stays linked to the same invoice");
  assert.equal(currentInvoice.assignmentChain.length,2,"both the original transfer and onward transfer remain in the chain");
  assert.equal(read("assignments/"+firstUid+"/"+assigned.assignmentId).status,"forwarded");
  assert.equal(read("assignments/"+secondUid+"/"+nextAssignmentId).status,"open");
  assert.equal(read("tasks/"+firstUid+"/"+assigned.taskId+"/status"),"completed");
  assert.equal(read("tasks/"+secondUid+"/"+read("assignments/"+secondUid+"/"+nextAssignmentId).taskId).kind,"financialAssignment");
  assert.equal(read("cashCustodyNotifications/"+secondUid+"/"+nextAssignmentId).type,"financialAssignment");

  const secondInbox=await invoke("GET","?resource=assignments",{},{
    profile:{uid:secondUid,role:"user",status:"active",fullName:"Second Assignee"},
    claims:{sub:secondUid}
  });
  assert.equal(secondInbox.items[0].invoice.taxRate,14);
  assert.equal(secondInbox.items[0].invoice.attachments["ATT-FORWARD-01"].fileName,"13672.pdf");

  const forwardedPatch=adminPatchCalls.slice(forwardPatchStart).find(patch=>Object.prototype.hasOwnProperty.call(patch,"documents/"+invoiceId));
  assert.ok(forwardedPatch,"forwarding writes the full invoice once");
  assertNoOverlappingPaths(forwardedPatch);

  await assert.rejects(
    invoke("POST","",{
      action:"forwardInvoiceAssignment",assignmentId:nextAssignmentId,nextAssigneeUid:firstUid,
      instruction:"محاولة إعادة الفاتورة إلى المرسل المباشر"
    },{
      profile:{uid:secondUid,role:"user",status:"active",fullName:"Second Assignee"},
      claims:{sub:secondUid}
    }),
    /غير المستخدم الذي أحال إليك/
  );

  const secondForwardPatchStart=adminPatchCalls.length;
  const forwardedToThird=await invoke("POST","",{
    action:"forwardInvoiceAssignment",assignmentId:nextAssignmentId,nextAssigneeUid:thirdUid,
    instruction:"استكمال المراجعة النهائية",
    invoice:{invoiceType:"purchase",date:"2026-11-19",number:"13672",partyId:"FIN-FORWARD-VENDOR",partyName:"Forward Supplier",partyTaxNumber:"329566725",currency:"EGP",taxCode:"",taxRate:14,taxAmount:"",discount:0,projectCode:""}
  },{
    profile:{uid:secondUid,role:"user",status:"active",fullName:"Second Assignee"},
    claims:{sub:secondUid}
  });
  assert.equal(forwardedToThird.status,"assigned");
  const thirdAssignmentId=forwardedToThird.nextAssignmentId;
  assert.equal(read("documents/"+invoiceId).assignedTo,thirdUid);
  assert.equal(read("documents/"+invoiceId).assignmentChain.length,3,"the handoff history records the originator and every assigned user");
  assert.equal(read("assignments/"+secondUid+"/"+nextAssignmentId).status,"forwarded");
  assert.equal(read("assignments/"+thirdUid+"/"+thirdAssignmentId).status,"open");
  assert.equal(read("cashCustodyNotifications/"+thirdUid+"/"+thirdAssignmentId).type,"financialAssignment");
  const secondForwardPatch=adminPatchCalls.slice(secondForwardPatchStart).find(patch=>Object.prototype.hasOwnProperty.call(patch,"documents/"+invoiceId));
  assert.ok(secondForwardPatch,"the second handoff writes the full invoice once");
  assertNoOverlappingPaths(secondForwardPatch);

  const thirdInbox=await invoke("GET","?resource=assignments",{},{
    profile:{uid:thirdUid,role:"user",status:"active",fullName:"Third Assignee"},
    claims:{sub:thirdUid}
  });
  assert.equal(thirdInbox.items[0].invoice.attachments["ATT-FORWARD-01"].fileName,"13672.pdf");
  assert.equal(thirdInbox.items[0].invoice.partyTaxNumber,"329566725");

  const completePatchStart=adminPatchCalls.length;
  const completed=await invoke("POST","",{
    action:"completeInvoiceAssignment",assignmentId:thirdAssignmentId,decision:"submit_for_review",
    invoice:{invoiceType:"purchase",date:"2026-11-19",number:"13672",partyId:"FIN-FORWARD-VENDOR",partyName:"Forward Supplier",partyTaxNumber:"329566725",currency:"EGP",taxCode:"",taxRate:14,taxAmount:"",discount:0},
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100,discount:0}]
  },{
    profile:{uid:thirdUid,role:"user",status:"active",fullName:"Third Assignee"},
    claims:{sub:thirdUid}
  });
  assert.equal(completed.status,"pending_review","the third user can send an incomplete invoice to review");
  assert.ok(read("reviewQueue/"+invoiceId));
  assert.equal(read("documents/"+invoiceId).taxCode,"VAT-IN-14","completed delegated invoices also receive the fixed input VAT code");
  assert.equal(read("documents/"+invoiceId).taxRate,14);
  assert.ok(!read("documents/"+invoiceId).errors.some(error=>error.includes("كود ضريبي")),"the fixed VAT code is already available when the invoice reaches review");
  assert.equal(read("documents/"+invoiceId).attachments["ATT-FORWARD-01"].fileName,"13672.pdf");
  const completedPatch=adminPatchCalls.slice(completePatchStart).find(patch=>Object.prototype.hasOwnProperty.call(patch,"documents/"+invoiceId));
  assert.ok(completedPatch,"completion writes the full invoice once");
  assertNoOverlappingPaths(completedPatch);

  const reviewerProfile={uid:reviewerUid,role:"user",status:"active",fullName:"Reviewer"};
  const corrected=await invoke("POST","",{
    action:"updateReviewInvoice",id:invoiceId,
    invoice:{invoiceType:"purchase",date:"2026-11-19",number:"13672",partyId:"FIN-FORWARD-VENDOR",partyName:"Forward Supplier",partyTaxNumber:"329566725",currency:"EGP",taxCode:"VAT-IN-14",taxType:"vat_input",taxRate:14,taxAmount:"",discount:0},
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100,discount:0}]
  },{profile:reviewerProfile,claims:{sub:reviewerUid}});
  assert.deepEqual(corrected.errors,[],"the reviewer can select the missing active input VAT code and clear the error");
  const approved=await invoke("POST","",{action:"review",id:invoiceId,decision:"approve"},{profile:reviewerProfile,claims:{sub:reviewerUid}});
  assert.equal(approved.status,"posted");
  assert.equal(read("documents/"+invoiceId).status,"posted");
});

test("posted manual journal edits create reviewed revisions and preserve the original ledger", async () => {
  await invoke("GET","?resource=bootstrap");
  const draft=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-19",description:"Permission journal test",reference:"PERM-JRN-01",
    lines:[{accountCode:"6100",debit:100,credit:0,description:"Before edit"},{accountCode:"1110",debit:0,credit:100,description:"Cash"}]
  });
  assert.equal(draft.status,"pending_review");
  const approved=await invoke("POST","",{action:"review",id:draft.id,decision:"approve",reason:"test approval"});
  assert.equal(approved.status,"posted");
  assert.equal(read("ledger/6100/2026-11/"+draft.id+"_1").debit,100);
  await assert.rejects(
    invoke("POST","",{action:"submitJournal",id:draft.id,date:"2026-11-19",description:"Silent direct edit must be blocked",reference:"PERM-JRN-01",
      lines:[{accountCode:"6200",debit:125,credit:0,description:"After edit"},{accountCode:"1110",debit:0,credit:125,description:"Cash"}]}),
    /القيد مرحّل/
  );

  const editCalls=[];
  const editPermission=(_profile,moduleId,action)=>{
    editCalls.push([moduleId,action]);
    if(moduleId!=="financial_journal"||action!=="edit")throw new Error("wrong journal edit permission scope");
    return true;
  };
  const revision=await invoke("POST","",{action:"createJournalRevision",id:draft.id,mode:"edit"},{
    profile:{uid:"FIN-JOURNAL-EDITOR",role:"user",status:"active",fullName:"Journal Editor"},
    claims:{sub:"FIN-JOURNAL-EDITOR"},requirePermission:editPermission
  });
  assert.equal(revision.status,"pending_review");
  assert.deepEqual(editCalls[0],["financial_journal","edit"]);
  assert.equal(read("documents/"+revision.id+"/revisionOf"),draft.id);
  assert.equal(read("documents/"+revision.id+"/status"),"pending_review");
  assert.equal(read("journals/"+draft.id+"/pendingRevisionId"),revision.id);
  assert.equal(read("journals/"+draft.id+"/status"),"posted","the posted original remains posted while its revision is in review");
  assert.equal(read("ledger/6100/2026-11/"+draft.id+"_1").debit,100,"the original ledger entry is preserved before approval");
  assert.equal(read("ledger/6200/2026-11/"+revision.id+"_3"),null,"the edited account has no ledger effect before approval");

  const edited=await invoke("POST","",{action:"updateReviewJournal",id:revision.id,
    journal:{date:"2026-11-21",description:"Permission journal test — amended",reference:"PERM-JRN-01",revisionNotes:"تم تصحيح الحساب والقيمة بناءً على المراجعة."},
    lines:[
      {accountCode:"6200",debit:125,credit:0,description:"After edit"},
      {accountCode:"1110",debit:0,credit:125,description:"Cash"}
    ]
  });
  assert.equal(edited.status,"pending_review");
  assert.deepEqual(edited.errors,[]);
  assert.equal(read("documents/"+revision.id+"/revisionNotes"),"تم تصحيح الحساب والقيمة بناءً على المراجعة.");

  const approvedRevision=await invoke("POST","",{action:"review",id:revision.id,decision:"approve",reason:"Approve amended manual journal"});
  assert.equal(approvedRevision.status,"posted");
  const adjusted=read("journals/"+revision.id);
  assert.equal(adjusted.sourceType,"journalRevision");
  assert.equal(adjusted.revisionOf,draft.id);
  assert.equal(adjusted.lines.length,4,"the approved revision posts reversal lines and the replacement lines together");
  assert.equal(read("journals/"+draft.id).status,"posted","the original journal is preserved as posted history");
  assert.equal(read("journals/"+draft.id+"/pendingRevisionId"),null);
  assert.equal(read("journals/"+draft.id+"/revisedByJournalId"),revision.id);
  assert.equal(read("ledger/6100/2026-11/"+draft.id+"_1").debit,100,"the original ledger row remains intact");
  assert.equal(read("ledger/6100/2026-11/"+revision.id+"_1").credit,100,"the revision posts an exact reversal of the original expense");
  assert.equal(read("ledger/6200/2026-11/"+revision.id+"_3").debit,125,"the replacement expense is posted only after approval");
  assert.equal(read("ledger/1110/2026-11/"+revision.id+"_4").credit,125,"the replacement cash amount is posted with the revised journal");
  await assert.rejects(
    invoke("POST","",{action:"createJournalRevision",id:draft.id,mode:"edit"}),
    /سبق عكسه أو تعديله/
  );

  const returnDraft=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-20",description:"Journal to return to review",reference:"PERM-JRN-RETURN-01",
    lines:[{accountCode:"6100",debit:50,credit:0,description:"Expense"},{accountCode:"1110",debit:0,credit:50,description:"Cash"}]
  });
  await invoke("POST","",{action:"review",id:returnDraft.id,decision:"approve",reason:"Approve for return test"});
  const returned=await invoke("POST","",{action:"createJournalRevision",id:returnDraft.id,mode:"return"});
  assert.equal(returned.status,"pending_review");
  assert.ok(read("reviewQueue/"+returned.id),"return to review creates a new visible review item");
  assert.equal(read("journals/"+returnDraft.id+"/pendingRevisionId"),returned.id);
  const rejected=await invoke("POST","",{action:"review",id:returned.id,decision:"reject",reason:"Test rejected revision"});
  assert.equal(rejected.status,"rejected");
  assert.equal(read("journals/"+returnDraft.id+"/pendingRevisionId"),null,"rejecting the revision releases the original journal lock");
  assert.equal(read("journals/"+returnDraft.id+"/status"),"posted","rejecting a revision never changes the original posted journal");

  const deleteDraft=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-20",description:"Journal to delete",reference:"PERM-JRN-DELETE-01",
    lines:[{accountCode:"6100",debit:20,credit:0,description:"Expense"},{accountCode:"1110",debit:0,credit:20,description:"Cash"}]
  });
  await invoke("POST","",{action:"review",id:deleteDraft.id,decision:"approve",reason:"Approve deletion test"});
  const deleteCalls=[];
  const deletePermission=(_profile,moduleId,action)=>{
    deleteCalls.push([moduleId,action]);
    if(moduleId!=="financial_journal"||action!=="delete")throw new Error("wrong journal delete permission scope");
    return true;
  };
  const removed=await invoke("POST","",{action:"deleteJournal",id:deleteDraft.id},{
    profile:{uid:"FIN-JOURNAL-DELETE",role:"user",status:"active",fullName:"Journal Deleter"},
    claims:{sub:"FIN-JOURNAL-DELETE"},requirePermission:deletePermission
  });
  assert.equal(removed.deleted,true);
  assert.deepEqual(deleteCalls[0],["financial_journal","delete"]);
  assert.equal(read("journals/"+deleteDraft.id),null);
  assert.equal(read("documents/"+deleteDraft.id),null);
  assert.equal(read("periods/2026-11/entries/"+deleteDraft.id),null);
  assert.equal(read("ledger/6100/2026-11/"+deleteDraft.id+"_1"),null);
  assert.equal(read("ledger/1110/2026-11/"+deleteDraft.id+"_2"),null);
});

test("legacy pending invoices persist their original duplicate link when approval detects a posted match", async () => {
  await invoke("GET","?resource=bootstrap");
  const vendorCode="VENDOR-LEGACY-DUPLICATE-APPROVAL";
  write("vendors/"+vendorCode,{code:vendorCode,name:"Legacy Duplicate Supplier",partyType:"vendor"});
  write("parties/"+vendorCode,{code:vendorCode,name:"Legacy Duplicate Supplier",partyType:"vendor"});
  const candidate=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-11-29",number:"PUR-OLD-PENDING-DUP",
    partyId:vendorCode,partyName:"Legacy Duplicate Supplier",currency:"EGP",
    lines:[{description:"Duplicate service",kind:"service",accountCode:"6100",quantity:1,unitPrice:150}]
  });
  assert.equal(candidate.status,"pending_review");
  const candidateDocument=read("documents/"+candidate.id),fingerprint=candidateDocument.fingerprint;
  const originalId="INV-LEGACY-POSTED-DUPLICATE-SOURCE";
  write("documents/"+originalId,{id:originalId,type:"invoice",invoiceType:"purchase",status:"posted",number:"PUR-ORIGINAL-001",date:"2026-11-29",partyId:vendorCode,partyName:"Legacy Duplicate Supplier",total:171,fingerprint});
  write("documentFingerprints/"+fingerprint,{documentId:originalId,createdAt:Date.now()});

  await assert.rejects(
    invoke("POST","",{action:"review",id:candidate.id,decision:"approve",reason:"legacy duplicate check"}),
    /الفاتورة مكررة ومربوطة بالمستند/
  );
  const persisted=read("documents/"+candidate.id);
  assert.equal(persisted.status,"duplicate_review");
  assert.equal(persisted.duplicateOf,originalId,"the original source ID is saved on the older pending invoice");
  assert.ok(persisted.warnings.some(warning=>warning.includes(originalId)));
  assert.equal(read("reviewQueue/"+candidate.id).status,"duplicate_review");
  const reviewItems=await invoke("GET","?resource=review");
  assert.equal(reviewItems.items[candidate.id].duplicateOf,originalId,"the review list receives the original invoice ID");
  const originalLookup=await invoke("GET","?resource=document&id="+encodeURIComponent(originalId));
  assert.equal(originalLookup.item.id,originalId,"the original invoice can be opened directly from the duplicate reference");
  const explicitDuplicateApproval=await invoke("POST","",{action:"review",id:candidate.id,decision:"approveDuplicate",reason:"Reviewed the original and explicitly approved this duplicate"});
  assert.equal(explicitDuplicateApproval.status,"posted","the reviewer can still deliberately approve a duplicate after inspecting its original");
  assert.equal(read("documents/"+candidate.id+"/duplicateOf"),originalId,"the posted duplicate keeps its link to the original invoice");
});

test("invoice drafts and review invoices are permanently deleted and their fingerprints are released", async () => {
  await invoke("GET","?resource=bootstrap");
  const draft=await invoke("POST","",{action:"saveInvoiceDraft",type:"purchase",date:"2026-11-19",number:"PUR-DELETE-01",partyId:"",lines:[{description:"Draft item",kind:"stock",itemCode:"",quantity:1,unitPrice:10}]});
  assert.equal(draft.status,"draft");
  const removedDraft=await invoke("POST","",{action:"deleteInvoice",id:draft.id,reason:"wrong upload"});
  assert.equal(removedDraft.status,"deleted");
  assert.equal(removedDraft.deleted,true);
  assert.equal(removedDraft.permanent,true);
  assert.equal(read("documents/"+draft.id),null,"deleting a draft removes the complete document record");
  assert.equal(read("reviewQueue/"+draft.id),null);

  write("vendors/VENDOR-CANCEL-01",{code:"VENDOR-CANCEL-01",name:"Cancel Supplier",partyType:"vendor"});
  write("parties/VENDOR-CANCEL-01",{code:"VENDOR-CANCEL-01",name:"Cancel Supplier",partyType:"vendor"});
  const invoiceData={action:"submitInvoice",type:"purchase",date:"2026-11-19",number:"PUR-CANCEL-01",partyId:"VENDOR-CANCEL-01",partyName:"Cancel Supplier",currency:"EGP",lines:[{description:"Service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}]};
  const pending=await invoke("POST","",invoiceData);
  assert.equal(pending.status,"pending_review");
  assert.ok(read("reviewQueue/"+pending.id));
  const originalLookup=await invoke("GET","?resource=document&id="+encodeURIComponent(pending.id));
  assert.equal(originalLookup.item.id,pending.id,"the review UI can fetch one original invoice directly by its ID");
  const original=read("documents/"+pending.id),fingerprint=original.fingerprint;
  assert.ok(fingerprint);
  // Model an existing fingerprint lock that may be left by an earlier invoice attempt.
  write("documentFingerprints/"+fingerprint,{documentId:pending.id,createdAt:Date.now()});
  assert.equal(read("documentFingerprints/"+fingerprint).documentId,pending.id);
  const removedPending=await invoke("POST","",{action:"deleteInvoice",id:pending.id,reason:"uploaded by mistake"});
  assert.equal(removedPending.status,"deleted");
  assert.equal(removedPending.permanent,true);
  assert.equal(read("documents/"+pending.id),null,"review invoice records are physically removed, not just marked cancelled");
  assert.equal(read("reviewQueue/"+pending.id),null);
  assert.equal(read("documentFingerprints/"+fingerprint),null,"the deleted invoice releases its duplicate fingerprint");
  await assert.rejects(invoke("POST","",{action:"deleteInvoice",id:pending.id}),/غير موجودة/);

  const uploadedAgain=await invoke("POST","",invoiceData);
  assert.equal(uploadedAgain.status,"pending_review","a new upload is not blocked by the deleted invoice's old fingerprint");
  assert.equal(uploadedAgain.duplicateOf||"","");

  const legacyId="INV-LEGACY-CANCELLED-CLEANUP",legacyFingerprint="FP-LEGACY-CANCELLED-CLEANUP";
  write("documents/"+legacyId,{id:legacyId,type:"invoice",invoiceType:"purchase",status:"cancelled",createdBy:claims.sub,number:"OLD-CANCELLED-01",fingerprint:legacyFingerprint});
  write("documentFingerprints/"+legacyFingerprint,{documentId:legacyId});
  const cleanedLegacy=await invoke("POST","",{action:"deleteInvoice",id:legacyId,reason:"Permanently remove old cancelled invoice"});
  assert.equal(cleanedLegacy.permanent,true,"legacy cancelled invoices can also be permanently cleaned up");
  assert.equal(read("documents/"+legacyId),null);
  assert.equal(read("documentFingerprints/"+legacyFingerprint),null);
});


test("project accounting events create review journals and only affect ledgers after approval", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-EVENT-ACCOUNTING-01",vendorCode="VENDOR-PROJECT-01";
  write("projects/"+projectCode,{code:projectCode,name:"Project Event Accounting",vendorCodes:[vendorCode],clientCodes:[]});
  write("vendors/"+vendorCode,{code:vendorCode,name:"Project Supplier",taxNumber:"123",status:"active"});
  write("partyLedger/vendor/"+vendorCode+"/2026-11/opening",{journalId:"OPENING-PROJECT-VENDOR",accountCode:"281",debit:0,credit:1000});
  await invoke("GET","?resource=bootstrap");
  assert.ok(read("costCenters/"+projectCode),"the project code is mirrored to the financial cost center master");

  const submitted=await invoke("POST","",{action:"submitProjectEvent",projectCode,event:{
    id:"EVT-SUPPLIER-PAYMENT-01",actionCode:"supplier_payment",actionName:"تسليم شيك للمورد",
    date:"2026-11-19",partyType:"vendor",partyCode:"",amount:250,settledAmount:250,
    currency:"EGP",paymentMethod:"cheque",referenceNo:"CHQ-001",status:"full",note:"Cheque handover"
  }});
  assert.equal(submitted.success,true);
  assert.equal(submitted.accountingImpact,true);
  assert.equal(submitted.accountingStatus,"pending_review");
  assert.ok(read("reviewQueue/"+submitted.journalId),"the project journal is sent to review automatically");
  assert.equal(read("documents/"+submitted.journalId).status,"pending_review");
  assert.equal(read("documents/"+submitted.journalId).sourceType,"projectEvent");
  assert.equal(read("documents/"+submitted.journalId).lines[0].costCenterId,projectCode);
  assert.equal(read("projects/"+projectCode+"/events/EVT-SUPPLIER-PAYMENT-01/partyCode"),vendorCode,"the single vendor linked to the project is inferred automatically");
  assert.equal(read("documents/"+submitted.journalId).lines[1].accountCode,"2140","an issued cheque credits outstanding cheques, not the bank account");
  assert.equal(read("ledger/281/2026-11/"+submitted.journalId+"_1"),null,"a proposed journal does not change the ledger before approval");

  const approved=await invoke("POST","",{action:"review",id:submitted.journalId,decision:"approve",reason:"Project cheque approved"});
  assert.equal(approved.status,"posted");
  assert.ok(read("ledger/281/2026-11/"+submitted.journalId+"_1"),"approval posts the payable line");
  assert.ok(read("costLedger/"+projectCode+"/2026-11/"+submitted.journalId+"_1"),"approval posts the cost-center line");
  assert.equal(read("projects/"+projectCode+"/events/EVT-SUPPLIER-PAYMENT-01/accountingStatus"),"posted");
  assert.equal(read("projects/"+projectCode+"/events/EVT-SUPPLIER-PAYMENT-01/accountingJournalId"),submitted.journalId);

  const note=await invoke("POST","",{action:"submitProjectEvent",projectCode,event:{
    id:"EVT-GENERAL-NOTE-01",actionCode:"general_note",actionName:"زيارة موقع",
    date:"2026-11-19",partyType:"",partyCode:"",amount:0,currency:"EGP",status:"completed",note:"Non-financial activity"
  }});
  assert.equal(note.accountingImpact,false);
  assert.equal(note.accountingStatus,"not_applicable");
  assert.equal(note.journalId,"");
  assert.equal(read("reviewQueue/EVT-GENERAL-NOTE-01"),null,"a non-financial project event does not create a review journal");
});


test("project-linked cash receipts create one timeline event after approval and notify authorized reviewers", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-CASH-TIMELINE-01",customerCode="CLIENT-CASH-TIMELINE-01";
  write("projects/"+projectCode,{code:projectCode,name:"Cash Timeline Project",clientCodes:[customerCode],vendorCodes:[]});
  write("clients/"+customerCode,{code:customerCode,name:"Project Customer"});
  write("users/FIN-REVIEWER-CASH-01",{uid:"FIN-REVIEWER-CASH-01",status:"active",role:"user",fullName:"Cash Reviewer",permissions:{financial_review:{view:true,approve:true}}});
  await invoke("GET","?resource=bootstrap");
  const movement=await invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-11-29",amount:250,currency:"EGP",partyId:customerCode,partyName:"Project Customer",projectCode,cashAccountCode:"1110",description:"Project collection"});
  assert.equal(movement.status,"pending_review");
  assert.ok(movement.reviewersNotified>=1,"at least one authorized reviewer is notified when the cash movement enters review");
  assert.ok(movement.pushNotifications.some(item=>item.recipientUid==="FIN-REVIEWER-CASH-01"));
  assert.ok(Object.keys(read("cashCustodyNotifications/FIN-REVIEWER-CASH-01")||{}).length>0);
  assert.equal(read("projects/"+projectCode+"/events"),null,"cash movement must not appear as an approved project event before journal approval");
  const posted=await invoke("POST","",{action:"review",id:movement.id,decision:"approve",reason:"Approve project collection"});
  assert.equal(posted.status,"posted");
  const events=Object.values(read("projects/"+projectCode+"/events")||{});
  const event=events.find(row=>row&&row.sourceDocumentId===movement.id);
  assert.ok(event,"the approved cash receipt is linked to the project timeline");
  assert.equal(event.accountingStatus,"posted");
  assert.equal(event.accountingJournalId,posted.journalId);
  assert.equal(event.financialEffect,"cash_in");
  assert.equal(event.amount,250);
  const journal=read("journals/"+posted.journalId);
  assert.ok(journal.lines.some(line=>line.accountCode==="2130"&&line.credit===250),"customer receipt remains a customer advance, not a second revenue posting");
});

test("project cash income and expenses carry the project cost center only on the income or expense line", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-CASH-CENTER-01";
  write("projects/"+projectCode,{code:projectCode,name:"Cash Center Project"});
  write("costCenters/"+projectCode,{code:projectCode,name:"Cash Center Project",projectCode,isProjectCenter:true,active:true});
  const income=await invoke("POST","",{action:"submitCash",movementType:"other_receipt",date:"2026-11-29",amount:125,currency:"EGP",projectCode,offsetAccountCode:"4200",cashAccountCode:"1110",description:"Project other income"});
  const incomePosted=await invoke("POST","",{action:"review",id:income.id,decision:"approve",reason:"Approve project income"});
  assert.equal(incomePosted.status,"posted");
  const incomeJournal=read("journals/"+incomePosted.journalId);
  assert.ok(incomeJournal.lines.some(line=>line.accountCode==="4200"&&line.credit===125&&line.costCenterId===projectCode),"project revenue is attributed to the project center");
  assert.equal(incomeJournal.lines.find(line=>line.accountCode==="1110").costCenterId||"","", "cash control account is not attributed as project revenue");
  const expense=await invoke("POST","",{action:"submitCash",movementType:"other_payment",date:"2026-11-29",amount:80,currency:"EGP",projectCode,offsetAccountCode:"6100",cashAccountCode:"1110",description:"Project other expense"});
  const expensePosted=await invoke("POST","",{action:"review",id:expense.id,decision:"approve",reason:"Approve project expense"});
  assert.equal(expensePosted.status,"posted");
  const expenseJournal=read("journals/"+expensePosted.journalId);
  assert.ok(expenseJournal.lines.some(line=>line.accountCode==="6100"&&line.debit===80&&line.costCenterId===projectCode),"project expense is attributed to the project center");
  assert.equal(expenseJournal.lines.find(line=>line.accountCode==="1110").costCenterId||"","", "cash control account is not attributed as project expense");
});

test("project invoice events are limited to linked parties, detect duplicate references and notify authorized reviewers", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-EVENT-INVOICE-SCOPE-01",vendorCode="VENDOR-EVENT-ALLOWED-01";
  write("projects/"+projectCode,{code:projectCode,name:"Event Invoice Scope",vendorCodes:[vendorCode],clientCodes:[]});
  write("vendors/"+vendorCode,{code:vendorCode,name:"Linked Supplier",taxNumber:"123456789"});
  write("users/FIN-REVIEWER-EVENT-01",{uid:"FIN-REVIEWER-EVENT-01",status:"active",role:"user",fullName:"Authorized Reviewer",permissions:{financial_review:{view:true,approve:true}}});
  await invoke("GET","?resource=bootstrap");
  const event={id:"EVT-SUPPLIER-INVOICE-SCOPE-01",actionCode:"supplier_invoice",actionName:"استلام فاتورة مورد",date:"2026-11-29",partyType:"vendor",partyCode:vendorCode,referenceNo:"SUP-INV-9901",invoiceNumber:"SUP-INV-9901",amount:450,netTotal:394.74,taxAmount:55.26,settledAmount:0,currency:"EGP",status:"open"};
  const result=await invoke("POST","",{action:"submitProjectEvent",projectCode,event});
  assert.equal(result.accountingStatus,"pending_review");
  assert.ok(read("reviewQueue/"+result.journalId),"the invoice event creates a draft journal in review");
  const invoiceJournal=read("documents/"+result.journalId);
  assert.ok(invoiceJournal.lines.some(line=>line.accountCode==="6100"&&line.debit===394.74),"supplier invoice posts net amount to the project expense");
  assert.ok(invoiceJournal.lines.some(line=>line.accountCode==="1410"&&line.debit===55.26),"supplier invoice posts input VAT separately");
  assert.ok(invoiceJournal.lines.some(line=>line.accountCode==="281"&&line.credit===450),"supplier balance is credited with the gross invoice total");
  assert.ok(result.pushNotifications.some(item=>item.recipientUid==="FIN-REVIEWER-EVENT-01"),"a user with review and approval permission is notified");
  assert.ok(Object.keys(read("cashCustodyNotifications/FIN-REVIEWER-EVENT-01")||{}).length>0,"the review notification is persisted for the authorized reviewer");
  await assert.rejects(invoke("POST","",{action:"submitProjectEvent",projectCode,event:{...event,id:"EVT-SUPPLIER-INVOICE-DUP-02"}}),/مسجل بالفعل/);
  await assert.rejects(invoke("POST","",{action:"submitProjectEvent",projectCode,event:{...event,id:"EVT-SUPPLIER-INVOICE-UNLINKED",partyCode:"VENDOR-NOT-LINKED-01",invoiceNumber:"SUP-INV-UNLINKED"}}),/غير مرتبط بهذا المشروع/);
  assert.equal(Object.keys(read("reviewQueue")||{}).filter(key=>key===result.journalId).length,1,"duplicate and unlinked events must not create extra review journals");
});

test("approved manual journal lines with project cost centers automatically create project timeline events", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-MANUAL-JOURNAL-TIMELINE-01";
  write("projects/"+projectCode,{code:projectCode,name:"Manual Journal Timeline Project"});
  write("costCenters/"+projectCode,{code:projectCode,name:"Manual Journal Timeline Project",projectCode,isProjectCenter:true,active:true});
  const submitted=await invoke("POST","",{action:"submitJournal",date:"2026-11-29",description:"Project site expense",reference:"SITE-EXP-001",currency:"EGP",lines:[
    {accountCode:"6100",debit:350,credit:0,description:"Site operating expense",costCenterId:projectCode,projectCode},
    {accountCode:"1110",debit:0,credit:350,description:"Cash paid"}
  ]});
  assert.equal(submitted.status,"pending_review");
  assert.ok(read("reviewQueue/"+submitted.id),"manual journal must be reviewed before posting");
  assert.equal(read("projects/"+projectCode+"/events"),null,"no project activity is written before the journal is approved");
  const approved=await invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"Approve project cost journal"});
  assert.equal(approved.status,"posted");
  const events=read("projects/"+projectCode+"/events")||{};
  const event=Object.values(events).find(row=>row&&row.sourceJournalId===submitted.id);
  assert.ok(event,"approved project-coded journal is represented in the project timeline");
  assert.equal(event.accountingStatus,"posted");
  assert.equal(event.accountingImpact,true);
  assert.equal(event.accountingJournalId,submitted.id);
  assert.equal(event.amount,350);
});

test("reviewers can edit project-event journals before posting", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-REVIEW-JOURNAL-01";
  write("projects/"+projectCode,{code:projectCode,name:"Journal Edit Project"});
  await invoke("GET","?resource=bootstrap");
  const journalId="PRJ-JRN-REVIEW-EDIT-01";
  const journal={id:journalId,type:"journal",sourceType:"projectEvent",sourceId:projectCode+"--EVT-01",projectCode,
    date:"2026-11-19",description:"Project event draft",reference:"EVT-01",currency:"EGP",status:"pending_review",
    lines:[{accountCode:"6100",debit:100,credit:0,description:"Initial",costCenterId:projectCode,projectCode},{accountCode:"1110",debit:0,credit:100,description:"Cash",costCenterId:projectCode,projectCode}]};
  write("documents/"+journalId,journal);
  write("reviewQueue/"+journalId,{id:journalId,documentId:journalId,type:"journal",status:"pending_review"});
  const result=await invoke("POST","",{action:"updateReviewJournal",id:journalId,
    journal:{date:"2026-11-19",description:"Corrected project event",reference:"EVT-EDIT"},
    lines:[{accountCode:"6200",debit:125,credit:0,description:"Corrected expense",costCenterId:projectCode,projectCode},{accountCode:"1110",debit:0,credit:125,description:"Cash",costCenterId:projectCode,projectCode}]});
  assert.equal(result.status,"pending_review");
  assert.deepEqual(result.errors,[]);
  assert.equal(read("documents/"+journalId+"/description"),"Corrected project event");
  assert.equal(read("documents/"+journalId+"/lines/0/accountCode"),"6200");
  assert.ok(read("reviewQueue/"+journalId),"the edited source journal remains in review");
  assert.equal(read("ledger/6200/2026-11/"+journalId+"_1"),null,"editing a review journal does not post it");
});

test("reviewers can edit transfer journals and add extra accounting lines before approval", async () => {
  await invoke("GET","?resource=bootstrap");
  const journalId="CUSTODY-TRANSFER-REVIEW-EDIT-01";
  write("documents/"+journalId,{
    id:journalId,type:"journal",sourceType:"cashCustodyTransfer",sourceId:"owner-1--transaction-1",
    ownerUid:"owner-1",custodyTransactionId:"transaction-1",custodyTransferId:"transfer-1",
    date:"2026-11-19",description:"Custody transfer draft",reference:"TRANSFER-EDIT-01",currency:"EGP",status:"pending_review",
    lines:[
      {accountCode:"1220",debit:100,credit:0,description:"Custody",partyType:"employeeCustody",partyId:"owner-1"},
      {accountCode:"1110",debit:0,credit:100,description:"Cash"}
    ]
  });
  write("reviewQueue/"+journalId,{id:journalId,documentId:journalId,type:"journal",status:"pending_review"});
  const result=await invoke("POST","",{action:"updateReviewJournal",id:journalId,
    journal:{date:"2026-11-19",description:"Corrected custody transfer",reference:"TRANSFER-EDIT-02"},
    lines:[
      {accountCode:"1220",debit:125,credit:0,description:"Custody adjustment"},
      {accountCode:"1110",debit:0,credit:100,description:"Cash"},
      {accountCode:"6100",debit:0,credit:25,description:"Additional credit line"}
    ]});
  assert.equal(result.status,"pending_review");
  assert.deepEqual(result.errors,[]);
  assert.equal(read("documents/"+journalId+"/description"),"Corrected custody transfer");
  assert.equal(read("documents/"+journalId+"/lines/2/accountCode"),"6100");
  assert.equal(read("documents/"+journalId+"/lines/2/credit"),25);
  assert.equal(read("documents/"+journalId+"/lines/0/partyType"),"employeeCustody","an unchanged analytic account retains its subledger type");
  assert.equal(read("documents/"+journalId+"/lines/0/partyId"),"owner-1","editing other fields must not discard its assigned employee");
  assert.ok(read("reviewQueue/"+journalId),"the edited transfer journal remains in review");
  assert.equal(read("ledger/1220/2026-11/"+journalId+"_1"),null,"editing a transfer journal does not affect the ledger");
  const unbalanced=await invoke("POST","",{action:"updateReviewJournal",id:journalId,
    lines:[
      {accountCode:"1220",debit:125,credit:0,description:"Custody adjustment",partyType:"employeeCustody",partyId:"owner-1"},
      {accountCode:"1110",debit:0,credit:100,description:"Cash"},
      {accountCode:"6100",debit:0,credit:20,description:"Additional credit line"}
    ]});
  assert.equal(unbalanced.status,"pending_review");
  assert.ok(unbalanced.errors.some(error=>error.includes("غير متوازن")),"an unbalanced edited journal must remain flagged for correction");
  assert.equal(read("ledger/1220/2026-11/"+journalId+"_1"),null,"unapproved edits never post ledger entries");
});

test("daily journals can be reversed through review and unposted entries can be cancelled", async () => {
  await invoke("GET","?resource=bootstrap");
  const postedDraft=await invoke("POST","",{action:"submitJournal",date:"2026-11-19",description:"Original journal to reverse",reference:"REV-ORIGINAL-01",
    lines:[{accountCode:"6100",debit:300,credit:0,description:"Expense"},{accountCode:"1110",debit:0,credit:300,description:"Cash"}]});
  const posted=await invoke("POST","",{action:"review",id:postedDraft.id,decision:"approve",reason:"Approve original"});
  assert.equal(posted.status,"posted");
  const reversal=await invoke("POST","",{action:"reverseJournal",id:postedDraft.id});
  assert.equal(reversal.status,"pending_review");
  const originalMonth=String(read("journals/"+postedDraft.id+"/date")).slice(0,7);
  const reversalMonth=String(read("documents/"+reversal.id+"/date")).slice(0,7);
  assert.equal(read("documents/"+reversal.id+"/lines/0/debit"),0);
  assert.equal(read("documents/"+reversal.id+"/lines/0/credit"),300);
  assert.equal(read("ledger/6100/"+reversalMonth+"/"+reversal.id+"_1"),null,"the reversal has no ledger effect before review");
  const reversed=await invoke("POST","",{action:"review",id:reversal.id,decision:"approve",reason:"Approve reversal"});
  assert.equal(reversed.status,"posted");
  assert.equal(read("journals/"+postedDraft.id+"/reversedByJournalId"),reversal.id);
  assert.equal(read("ledger/6100/"+originalMonth+"/"+postedDraft.id+"_1").debit,300);
  assert.equal(read("ledger/6100/"+reversalMonth+"/"+reversal.id+"_1").credit,300);
  write("journals/"+postedDraft.id+"/reversedByJournalId",null);
  write("documents/"+postedDraft.id+"/reversedByJournalId",null);
  const removedFamily=await invoke("POST","",{action:"deleteJournal",id:postedDraft.id,reason:"Clean financial initialization"});
  assert.equal(removedFamily.deleted,true);
  assert.equal(removedFamily.deletedIds.length,2,"original and approved reversal are both removed");
  assert.equal(read("journals/"+postedDraft.id),null);
  assert.equal(read("journals/"+reversal.id),null);
  assert.equal(read("ledger/6100/"+originalMonth+"/"+postedDraft.id+"_1"),null);
  assert.equal(read("ledger/6100/"+reversalMonth+"/"+reversal.id+"_1"),null);

  const draft=await invoke("POST","",{action:"submitJournal",date:"2026-11-19",description:"Journal to cancel",reference:"REV-CANCEL-01",
    lines:[{accountCode:"6100",debit:50,credit:0,description:"Expense"},{accountCode:"1110",debit:0,credit:50,description:"Cash"}]});
  assert.equal(draft.status,"pending_review");
  const cancelled=await invoke("POST","",{action:"cancelJournal",id:draft.id,reason:"Entered in error"});
  assert.equal(cancelled.status,"cancelled");
  assert.equal(read("reviewQueue/"+draft.id),null);
  assert.equal(read("documents/"+draft.id+"/status"),"cancelled");
});

test("unposting a manual journal returns its full posted reversal family to review and removes all ledger impacts", async () => {
  await invoke("GET","?resource=bootstrap");
  const originalId="UNPOST-MANUAL-ORIGINAL-01",reversalId="UNPOST-MANUAL-REVERSAL-01";
  const originalLines=[{accountCode:"6100",debit:125,credit:0,description:"Test expense"},{accountCode:"1110",debit:0,credit:125,description:"Cash"}];
  const reversalLines=[{accountCode:"6100",debit:0,credit:125,description:"Reverse test expense"},{accountCode:"1110",debit:125,credit:0,description:"Reverse cash"}];
  write("journals/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"manual",reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("documents/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"manual",reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("journals/"+reversalId,{id:reversalId,type:"journal",status:"posted",date:"2026-11-19",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  write("documents/"+reversalId,{id:reversalId,type:"journal",status:"posted",date:"2026-11-19",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  for(const [id,date,lines] of [[originalId,"2026-11-18",originalLines],[reversalId,"2026-11-19",reversalLines]]){
    write("periods/2026-11/entries/"+id,{id,status:"posted",date});
    write("ledger/6100/2026-11/"+id+"_1",{accountCode:"6100",debit:lines[0].debit,credit:lines[0].credit});
    write("ledger/1110/2026-11/"+id+"_2",{accountCode:"1110",debit:lines[1].debit,credit:lines[1].credit});
  }
  const result=await invoke("POST","",{action:"unpostJournal",id:originalId,reason:"Return journal chain to review"});
  assert.equal(result.unposted,true);
  assert.deepEqual(new Set(result.unpostedIds),new Set([originalId,reversalId]));
  assert.ok(result.returnedReviewIds.includes(originalId));
  assert.ok(result.returnedReviewIds.includes(reversalId));
  for(const id of [originalId,reversalId]){
    assert.equal(read("journals/"+id),null);
    assert.equal(read("documents/"+id+"/status"),"pending_review");
    assert.equal(read("reviewQueue/"+id+"/status"),"pending_review");
    assert.equal(read("periods/2026-11/entries/"+id),null);
  }
  assert.equal(read("ledger/6100/2026-11/"+originalId+"_1"),null);
  assert.equal(read("ledger/6100/2026-11/"+reversalId+"_1"),null);
  const postedAgain=await invoke("POST","",{action:"review",id:originalId,decision:"approve",reason:"Reapprove original after unpost"});
  assert.equal(postedAgain.status,"posted");
  const reversalAgain=await invoke("POST","",{action:"review",id:reversalId,decision:"approve",reason:"Reapprove reversal after original"});
  assert.equal(reversalAgain.status,"posted");
  assert.equal(read("journals/"+originalId+"/reversedByJournalId"),reversalId);
});

test("unposting a linked sales COGS journal follows direct links without reading entire journal collections", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="UNPOST-COGS-INVOICE-01",saleId="UNPOST-COGS-SALE-01",cogsId="UNPOST-COGS-CHILD-01";
  const saleLines=[{accountCode:"1210",debit:114,credit:0,partyType:"customer",partyId:"UNPOST-COGS-CUSTOMER"},{accountCode:"4100",debit:0,credit:100},{accountCode:"1411",debit:0,credit:14}];
  const cogsLines=[{accountCode:"5100",debit:45,credit:0},{accountCode:"1300",debit:0,credit:45}];
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"sales",status:"posted",number:"SALE-COGS-UNPOST-01",date:"2026-11-18",journalId:saleId,cogsJournalId:cogsId,lines:[{description:"Stock item",kind:"stock",itemCode:"ITEM-COGS-UNPOST-01",quantity:1,unitPrice:100}]});
  const sale={id:saleId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"invoice",sourceId:invoiceId,relatedJournalId:cogsId,relatedCogsJournalId:cogsId,lines:saleLines};
  const cogs={id:cogsId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"salesInvoiceCogs",sourceId:invoiceId,relatedJournalId:saleId,lines:cogsLines};
  write("journals/"+saleId,sale);write("documents/"+saleId,sale);
  write("journals/"+cogsId,cogs);write("documents/"+cogsId,cogs);
  write("inventory/movements/UNPOST-COGS-MOV-01",{id:"UNPOST-COGS-MOV-01",invoiceId,journalId:saleId,itemCode:"ITEM-COGS-UNPOST-01",warehouseCode:"default",quantity:-1,value:-45});
  write("inventory/movements/UNRELATED-MOV-01",{id:"UNRELATED-MOV-01",invoiceId:"ANOTHER-INVOICE",journalId:"ANOTHER-JOURNAL",itemCode:"OTHER-ITEM",warehouseCode:"default",quantity:-2,value:-90});
  write("inventory/balances/default/ITEM-COGS-UNPOST-01",{quantity:0,value:0,averageCost:0});
  for(const [id,lines] of [[saleId,saleLines],[cogsId,cogsLines]]){
    write("periods/2026-11/entries/"+id,{id,status:"posted",date:"2026-11-18"});
    lines.forEach((line,index)=>{
      const key=id+"_"+(index+1);
      write("ledger/"+line.accountCode+"/2026-11/"+key,{journalId:id,accountCode:line.accountCode,debit:line.debit||0,credit:line.credit||0});
    });
  }

  const readStart=adminReadCalls.length,queryStart=adminReadQueryCalls.length;
  const result=await invoke("POST","",{action:"unpostJournal",id:cogsId,reason:"Return linked sale and COGS journals to review"});
  const reads=adminReadCalls.slice(readStart),queries=adminReadQueryCalls.slice(queryStart);
  assert.equal(result.unposted,true);
  assert.deepEqual(new Set(result.unpostedIds),new Set([saleId,cogsId]));
  assert.deepEqual(result.returnedInvoiceIds,[invoiceId]);
  assert.equal(read("documents/"+invoiceId+"/status"),"pending_review");
  assert.equal(read("journals/"+saleId),null);
  assert.equal(read("journals/"+cogsId),null);
  assert.equal(read("periods/2026-11/entries/"+saleId),null);
  assert.equal(read("periods/2026-11/entries/"+cogsId),null);
  assert.ok(reads.includes("documents/"+invoiceId));
  assert.equal(reads.includes("documents"),false,"unposting must not download every document record");
  assert.equal(reads.includes("journals"),false,"unposting must not download every posted journal");
  assert.equal(reads.includes("inventory/movements"),false,"unposting must not download the complete stock movement history");
  assert.ok(queries.some(query=>query.path==="inventory/movements"&&query.orderBy==="invoiceId"&&query.equalTo===invoiceId));
  const restoredStock=read("inventory/balances/default/ITEM-COGS-UNPOST-01");
  assert.equal(restoredStock.quantity,1);
  assert.equal(restoredStock.value,45);
  assert.equal(restoredStock.averageCost,45);
  assert.equal(read("inventory/movements/UNPOST-COGS-MOV-01/cancelledByJournalUnpost"),true);
  assert.equal(read("inventory/movements/UNRELATED-MOV-01/cancelledByJournalUnpost"),null);
});

test("unposting an invoice journal returns its invoice to review and removes stock, supplier and GL posting effects", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="UNPOST-INVOICE-SOURCE-01",journalId="UNPOST-INVOICE-JOURNAL-01";
  const lines=[{accountCode:"1300",debit:1000,credit:0,description:"Stock"},{accountCode:"1410",debit:140,credit:0,description:"Input VAT"},{accountCode:"281",debit:0,credit:1140,partyType:"vendor",partyId:"UNPOST-VENDOR"}];
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-11-18",number:"PUR-UNPOST-01",partyId:"UNPOST-VENDOR",partyName:"Supplier",fingerprint:"FP-UNPOST-01",totals:{net:1000,vat:140,total:1140},lines:[{description:"Stock item",kind:"stock",itemCode:"ITEM-UNPOST-01",quantity:2,unitPrice:500}],journalId});
  // Invoice-generated journals live only under journals/ and historically omit type.
  write("journals/"+journalId,{id:journalId,status:"posted",date:"2026-11-18",sourceType:"invoice",sourceId:invoiceId,lines});
  write("inventory/balances/default/ITEM-UNPOST-01",{quantity:2,value:1000,averageCost:500});
  write("inventory/movements/MOV-UNPOST-01",{id:"MOV-UNPOST-01",date:"2026-11-18",invoiceId,journalId,itemCode:"ITEM-UNPOST-01",warehouseCode:"default",kind:"purchase",quantity:2,unitCost:500,value:1000,createdAt:100});
  write("sourceLocks/invoice_"+invoiceId,{journalId});
  write("periods/2026-11/entries/"+journalId,{id:journalId,status:"posted",date:"2026-11-18"});
  write("ledger/1300/2026-11/"+journalId+"_1",{accountCode:"1300",debit:1000,credit:0});
  write("partyLedger/vendor/UNPOST-VENDOR/2026-11/"+journalId+"_3",{accountCode:"281",debit:0,credit:1140});
  const result=await invoke("POST","",{action:"unpostJournal",id:journalId,reason:"Return invoice to review"});
  assert.equal(result.unposted,true);
  assert.deepEqual(result.returnedInvoiceIds,[invoiceId]);
  assert.equal(read("documents/"+invoiceId+"/status"),"pending_review");
  assert.equal(read("documents/"+invoiceId+"/journalId"),null);
  assert.equal(read("documents/"+invoiceId+"/accountingStatus"),"pending_review");
  assert.equal(read("reviewQueue/"+invoiceId+"/status"),"pending_review");
  assert.equal(read("sourceLocks/invoice_"+invoiceId),null);
  assert.equal(read("journals/"+journalId),null);
  assert.equal(read("documents/"+journalId),null);
  assert.equal(read("periods/2026-11/entries/"+journalId),null);
  assert.equal(read("ledger/1300/2026-11/"+journalId+"_1"),null);
  assert.equal(read("partyLedger/vendor/UNPOST-VENDOR/2026-11/"+journalId+"_3"),null);
  assert.equal(read("inventory/balances/default/ITEM-UNPOST-01").quantity,0);
  assert.equal(read("inventory/balances/default/ITEM-UNPOST-01").value,0);
  assert.equal(read("inventory/movements/MOV-UNPOST-01/cancelledByJournalUnpost"),true);
  assert.ok(Object.values(read("audit")||{}).some(item=>item&&item.action==="unpost_source_invoice_to_review"&&item.documentId===invoiceId&&item.snapshot));
});

test("a transferred invoice recipient can permanently delete the assigned invoice and close its task", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="INV-ASSIGNED-CANCEL-01",recipientUid="FIN-CANCEL-RECIPIENT";
  write("users/"+recipientUid,{uid:recipientUid,status:"active",role:"user",fullName:"Invoice Recipient"});
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"purchase",status:"draft",createdBy:claims.sub,createdByName:"Finance Test",number:"CANCEL-01",date:"2026-11-19",partyId:"VENDOR-X",partyName:"Supplier",currency:"EGP",lines:[]});
  const assigned=await invoke("POST","",{action:"assignInvoice",invoiceId,assigneeUid:recipientUid,instruction:"Review invoice"});
  const result=await invoke("POST","",{action:"deleteInvoice",id:invoiceId,reason:"Wrong invoice uploaded"},{
    profile:{uid:recipientUid,role:"user",status:"active",fullName:"Invoice Recipient"},
    claims:{sub:recipientUid}
  });
  assert.equal(result.status,"deleted");
  assert.equal(result.permanent,true);
  assert.equal(read("documents/"+invoiceId),null,"the transferred invoice record is permanently deleted");
  assert.equal(read("assignments/"+recipientUid+"/"+assigned.assignmentId+"/status"),"cancelled");
  assert.equal(read("tasks/"+recipientUid+"/"+assigned.taskId+"/status"),"completed");

  const senderInvoiceId="INV-ASSIGNED-CANCEL-BY-SENDER";
  write("documents/"+senderInvoiceId,{id:senderInvoiceId,type:"invoice",invoiceType:"purchase",status:"draft",createdBy:claims.sub,createdByName:"Finance Test",number:"CANCEL-SENDER-01",date:"2026-11-19",partyId:"VENDOR-X",partyName:"Supplier",currency:"EGP",lines:[]});
  const senderAssignment=await invoke("POST","",{action:"assignInvoice",invoiceId:senderInvoiceId,assigneeUid:recipientUid,instruction:"Review invoice for sender cancellation"});
  const senderCancelled=await invoke("POST","",{action:"deleteInvoice",id:senderInvoiceId,reason:"Reset test data"});
  assert.equal(senderCancelled.status,"deleted","the original sender with invoice-delete permission can permanently delete an assigned invoice");
  assert.equal(read("documents/"+senderInvoiceId),null);
  assert.equal(read("assignments/"+recipientUid+"/"+senderAssignment.assignmentId+"/status"),"cancelled");
  assert.equal(read("sentAssignments/"+claims.sub+"/"+senderAssignment.assignmentId+"/status"),"cancelled");
  assert.equal(read("tasks/"+recipientUid+"/"+senderAssignment.taskId+"/status"),"completed");
});


test("incoming cheques use a clearing account then transfer to bank on collection", async () => {
  await invoke("GET","?resource=bootstrap");
  const projectCode="PRJ-INCOMING-CHEQUE-01",customerCode="CUSTOMER-CHEQUE-01";
  write("projects/"+projectCode,{code:projectCode,name:"Incoming Cheque Project",clientCodes:[customerCode],vendorCodes:[]});
  write("clients/"+customerCode,{code:customerCode,name:"Cheque Customer",status:"active"});
  write("partyLedger/customer/"+customerCode+"/2026-11/opening",{journalId:"OPENING-CHEQUE-CUSTOMER",accountCode:"1210",debit:1000,credit:0});
  await invoke("GET","?resource=bootstrap");

  const received=await invoke("POST","",{action:"submitProjectEvent",projectCode,event:{
    id:"EVT-IN-CHEQUE-01",actionCode:"cheque_received",actionName:"استلام شيك",
    date:"2026-11-19",partyType:"client",amount:400,settledAmount:400,currency:"EGP",
    paymentMethod:"cheque",referenceNo:"CHQ-IN-01",status:"full"
  }});
  assert.equal(received.accountingStatus,"pending_review");
  const receivedJournal=read("documents/"+received.journalId);
  assert.ok(receivedJournal.lines.some(line=>line.accountCode==="1130"&&line.debit===400),"incoming cheque is recorded under cheques in collection");
  assert.ok(receivedJournal.lines.some(line=>line.accountCode==="1210"&&line.credit===400),"customer receivable is reduced");
  await invoke("POST","",{action:"review",id:received.journalId,decision:"approve",reason:"Accept customer cheque"});
  assert.ok(read("ledger/1130/2026-11/"+received.journalId+"_1"));

  const cleared=await invoke("POST","",{action:"submitProjectEvent",projectCode,event:{
    id:"EVT-CLEAR-CHEQUE-01",actionCode:"cheque_cleared_in",actionName:"تحصيل الشيك بالبنك",
    date:"2026-11-19",partyType:"client",partyCode:customerCode,amount:400,settledAmount:400,
    currency:"EGP",paymentMethod:"bank_transfer",referenceNo:"CHQ-IN-01",status:"full"
  }});
  const clearedJournal=read("documents/"+cleared.journalId);
  assert.ok(clearedJournal.lines.some(line=>line.accountCode==="1120"&&line.debit===400),"clearing moves the amount into bank");
  assert.ok(clearedJournal.lines.some(line=>line.accountCode==="1130"&&line.credit===400),"clearing removes the cheque from transit");
  await invoke("POST","",{action:"review",id:cleared.journalId,decision:"approve",reason:"Bank cleared"});
  assert.ok(read("ledger/1120/2026-11/"+cleared.journalId+"_1"));
});


test("cash custody recovery sync creates a missing review journal once and reports retries as existing", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid="CUSTODY-RECOVERY-OWNER",transactionId="CUSTODY-RECOVERY-01";
  write("users/"+ownerUid,{uid:ownerUid,status:"active",role:"user",fullName:"Recovery Employee"});
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid,bookScope:"personal",type:"expense",amount:87.5,currency:"EGP",
    date:"2026-11-19",description:"Previously saved custody movement",status:"pending",
    financialReviewStatus:"blocked",createdBy:ownerUid,createdByName:"Recovery Employee"
  });

  const first=await invoke("POST","",{action:"syncCashCustodyJournals",ownerUid,transactions:[{id:transactionId}]});
  assert.equal(first.failed,0);
  assert.equal(first.created,1);
  const journalId=read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialDocumentId");
  assert.ok(journalId,"recovery sync links the previously saved custody transaction");
  write("projects/PRJ-CUSTODY-REVIEW",{code:"PRJ-CUSTODY-REVIEW",name:"Custody Review Project"});
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/projectCode","PRJ-CUSTODY-REVIEW");
  const detailed=await invoke("GET","?resource=document&id="+encodeURIComponent(journalId));
  assert.equal(detailed.item.lines.length,2,"review detail returns the complete accounting journal");
  assert.equal(detailed.sourceDetails.kind,"cashCustody","journal detail includes the original custody movement");
  assert.equal(detailed.sourceDetails.employeeName,"Recovery Employee");
  assert.equal(detailed.sourceDetails.amount,87.5);
  assert.equal(detailed.sourceDetails.projectName,"Custody Review Project");
  assert.ok(read("reviewQueue/"+journalId),"recovered journal appears in the financial review queue");
  assert.equal(read("documents/"+journalId+"/status"),"pending_review");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialReviewStatus"),"pending_review");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialReviewError"),null,"a successful retry clears the previous sync error");

  const retry=await invoke("POST","",{action:"syncCashCustodyJournals",ownerUid,transactions:[{id:transactionId}]});
  assert.equal(retry.failed,0);
  assert.equal(retry.created,0,"retrying an already-linked journal must not be counted as a new journal");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialDocumentId"),journalId);
  assert.ok(read("reviewQueue/"+journalId),"the same journal remains in the review queue");
});

test("personal custody movements create a single accounting review journal and approve paired books together", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid="CUSTODY-EMPLOYEE-01",projectCode="PRJ-CUSTODY-ACCOUNTING-01",transactionId="CUSTODY-EXPENSE-01",mirrorId="CUSTODY-COMPANY-MIRROR-01";
  write("users/"+ownerUid,{uid:ownerUid,status:"active",role:"user",fullName:"Custody Employee"});
  write("projects/"+projectCode,{code:projectCode,name:"Custody Project"});
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid,bookScope:"personal",type:"expense",amount:125,currency:"EGP",
    date:"2026-11-19",description:"Project field expense",projectCode,status:"approved",
    linkedOwnerUid:"test-admin",linkedTransactionId:mirrorId,pairRole:"origin",createdBy:ownerUid,createdByName:"Custody Employee"
  });
  write("cashCustodies/test-admin/transactions/"+mirrorId,{
    id:mirrorId,ownerUid:"test-admin",bookScope:"company",type:"receipt",amount:125,currency:"EGP",
    date:"2026-11-19",description:"Linked employee custody",projectCode,status:"approved",
    linkedOwnerUid:ownerUid,linkedTransactionId:transactionId,pairRole:"counterparty"
  });
  await invoke("GET","?resource=bootstrap");

  const result=await invoke("POST","",{action:"submitCashCustodyJournal",ownerUid,transactionId});
  assert.equal(result.status,"pending_review");
  assert.ok(read("reviewQueue/"+result.id),"personal custody journal appears in financial review");
  assert.equal(read("documents/"+result.id+"/sourceType"),"cashCustody");
  assert.equal(read("documents/"+result.id+"/lines/0/costCenterId"),projectCode);
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/status"),"pending");
  assert.equal(read("cashCustodies/test-admin/transactions/"+mirrorId+"/status"),"pending");
  assert.equal(read("ledger/6100/2026-11/"+result.id+"_1"),null,"custody movement cannot affect ledger before review");

  const approved=await invoke("POST","",{action:"review",id:result.id,decision:"approve",reason:"Approve custody expense"});
  assert.equal(approved.status,"posted");
  assert.ok(read("ledger/6100/2026-11/"+result.id+"_1"));
  assert.ok(read("partyLedger/employeeCustody/"+ownerUid+"/2026-11/"+result.id+"_2"));
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/status"),"approved");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/financialReviewStatus"),"posted");
  assert.equal(read("cashCustodies/test-admin/transactions/"+mirrorId+"/status"),"approved");
  assert.equal(read("cashCustodies/test-admin/transactions/"+mirrorId+"/financialReviewStatus"),"posted");
});
 
test("personal custody corrections create a linked inverse event and reverse the original only after the inverse journal is approved", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid="test-admin",projectCode="PRJ-CUSTODY-REVERSAL-01",originalId="CUSTODY-REVERSAL-ORIGINAL-01",originalEventId="EVT-CUSTODY-ORIGINAL-01",originalJournalId="CUSTODY-REVERSAL-POSTED-JOURNAL-01",vendorCode="VENDOR-CUSTODY-REVERSAL-01";
  write("users/FIN-REVIEWER-CUSTODY-01",{uid:"FIN-REVIEWER-CUSTODY-01",status:"active",role:"user",fullName:"Custody Reviewer",permissions:{financial_review:{view:true,approve:true}}});
  write("vendors/"+vendorCode,{code:vendorCode,name:"Reversal Supplier"});
  write("projects/"+projectCode,{code:projectCode,name:"Custody Reversal Project",vendorCodes:[vendorCode],clientCodes:[]});
  write("projects/"+projectCode+"/events/"+originalEventId,{id:originalEventId,projectCode,actionCode:"supplier_payment",actionName:"سداد مورد من العهدة",partyType:"vendor",partyCode:vendorCode,partyName:"Reversal Supplier",date:"2026-11-20",amount:100,status:"posted",accountingStatus:"posted"});
  write("documents/"+originalJournalId,{id:originalJournalId,type:"journal",sourceType:"cashCustody",status:"posted"});
  write("cashCustodies/"+ownerUid+"/transactions/"+originalId,{id:originalId,ownerUid,bookScope:"personal",type:"expense",amount:100,currency:"EGP",date:"2026-11-20",description:"Supplier payment from custody",projectCode,linkedProjectEventId:originalEventId,status:"approved",financialReviewStatus:"posted",financialDocumentId:originalJournalId,createdBy:ownerUid,createdByName:"Finance Test"});

  const reversal=await invoke("POST","",{action:"reverseCashCustodyTransaction",ownerUid,transactionId:originalId});
  assert.equal(reversal.status,"pending_review");
  const reversalMonth=String(read("documents/"+reversal.journalId+"/date")).slice(0,7);
  assert.ok(reversal.journalId);
  const reversedMovement=read("cashCustodies/"+ownerUid+"/transactions/"+reversal.reversalId);
  assert.equal(reversedMovement.reversalOf,originalId);
  assert.equal(reversedMovement.type,"refund","an expense reversal is represented as a refund movement");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+originalId+"/status"),"approved","the original remains unchanged before approval of the inverse");
  assert.ok(read("projects/"+projectCode+"/events/"+originalEventId+"/reversalEventId"),"the original project event is linked to its opposite event");
  const inverseEvent=read("projects/"+projectCode+"/events/"+reversedMovement.linkedProjectEventId);
  assert.equal(inverseEvent.actionCode,"supplier_refund");
  assert.equal(inverseEvent.accountingStatus,"pending_review");
  assert.ok(read("reviewQueue/"+reversal.journalId));
  assert.ok(reversal.pushNotifications.some(item=>item.recipientUid==="FIN-REVIEWER-CUSTODY-01"));

  const posted=await invoke("POST","",{action:"review",id:reversal.journalId,decision:"approve",reason:"Approve custody reversal"});
  assert.equal(posted.status,"posted");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+originalId+"/status"),"reversed");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+reversal.reversalId+"/status"),"approved");
  assert.ok(read("ledger/6100/"+reversalMonth+"/"+reversal.journalId+"_2"),"the inverse movement credits expense only after approval");
  await assert.rejects(invoke("POST","",{action:"reverseCashCustodyTransaction",ownerUid,transactionId:originalId}),/حركة العهدة الأصلية غير موجودة|لا يمكن عكس حركة|حدث عكسي/);
});

test("partner current accounts create separate analytical ledgers and transfer approved custody rows in both directions", async () => {
  await invoke("GET","?resource=bootstrap");
  const haithamUid="PARTNER-HAITHAM-TEST",thabetUid="PARTNER-THABET-TEST",transactionId="PARTNER-CUSTODY-TRANSFER-01";
  write("users/"+haithamUid,{uid:haithamUid,status:"active",role:"user",username:"haitham Ibrahim mahmoud",fullName:"Haitham Ibrahim Mahmoud"});
  write("users/"+thabetUid,{uid:thabetUid,status:"active",role:"user",username:"Thabetrabea",fullName:"Thabet Rabea",email:"thabetrabea@gmail.com"});
  const inactiveThabetUid="PARTNER-THABET-INACTIVE-TEST";
  write("users/"+inactiveThabetUid,{uid:inactiveThabetUid,status:"disabled",role:"user",username:"Thabetrabea",fullName:"Thabet Old Account",email:"thabet.old@example.com"});
  const attachmentsManifest={fileIds:["ATTACHMENT-KEEP-01"],notes:"must remain linked to original custody record"};
  write("cashCustodies/"+haithamUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid:haithamUid,bookScope:"personal",type:"expense",amount:350,currency:"EGP",
    date:"2026-11-20",description:"Partner travel expense",reference:"PC-001",status:"approved",
    createdBy:haithamUid,createdByName:"Haitham Ibrahim Mahmoud",attachmentsManifest
  });
  await invoke("GET","?resource=bootstrap");
  assert.equal(read("chartOfAccounts/32").name,"جاري الشركاء");
  assert.equal(read("chartOfAccounts/3201").subledgerType,"partnerCurrentAccount");
  assert.equal(read("chartOfAccounts/3202").subledgerType,"partnerCurrentAccount");
  const configured=await invoke("GET","?resource=partnerCurrentAccounts");
  assert.deepEqual(configured.items.map(item=>item.accountCode).sort(),["3201","3202"]);
  assert.equal(configured.items.find(item=>item.uid===haithamUid).partnerName,"م/ هيثم إبراهيم");
  assert.equal(configured.items.find(item=>item.accountCode==="3202").uid,thabetUid,"Thabet's current account must resolve only by his exact active email, not the inactive duplicate username");
  assert.equal(configured.items.find(item=>item.uid===thabetUid).partnerName,"أ/ ثابت ربيع");
  assert.equal(configured.items.find(item=>item.uid===thabetUid).active,true);

  const draft=await invoke("POST","",{action:"submitCashCustodyJournal",ownerUid:haithamUid,transactionId});
  assert.equal(draft.status,"pending_review");
  const approval=await invoke("POST","",{action:"review",id:draft.id,decision:"approve"});
  assert.equal(approval.status,"posted");
  assert.equal(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/financialReviewStatus"),"posted");
  const originalCustodyJournal=read("journals/"+draft.id);
  assert.ok(originalCustodyJournal.lines.some(line=>line.accountCode==="6100"&&line.debit===350),"a custody movement explicitly typed as expense is automatically posted to the default operating expense account");
  assert.equal(originalCustodyJournal.lines.filter(line=>line.accountCode==="6100").reduce((sum,line)=>sum+Number(line.debit||0)-Number(line.credit||0),0),350);

  const transferred=await invoke("POST","",{action:"transferPartnerCurrentAccount",ownerUid:haithamUid,transactionId,direction:"toCurrent"});
  assert.equal(transferred.status,"pending_review");
  const transferMonth=String(read("documents/"+transferred.journalId+"/date")).slice(0,7);
  const sourceMonth=String(read("journals/"+draft.id+"/date")).slice(0,7);
  assert.equal(transferred.accountCode,"3201");
  assert.equal(read("documents/"+transferred.journalId+"/status"),"pending_review");
  assert.ok(read("reviewQueue/"+transferred.journalId),"partner transfer must wait in the accounting review queue");
  assert.notEqual(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/active"),true);
  assert.deepEqual(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/attachmentsManifest"),attachmentsManifest);
  assert.equal(read("partyLedger/partnerCurrentAccount/"+haithamUid+"/"+transferMonth),null,"the partner ledger must not change before approval");
  const approvedTransfer=await invoke("POST","",{action:"review",id:transferred.journalId,decision:"approve",reason:"Approve partner custody reclassification"});
  assert.equal(approvedTransfer.status,"posted");
  const partnerTransferJournal=read("journals/"+transferred.journalId);
  assert.ok(partnerTransferJournal.lines.some(line=>line.accountCode==="3201"&&line.debit===350),"a personal expense transferred to partner current is recorded as a partner receivable");
  assert.ok(partnerTransferJournal.lines.some(line=>line.accountCode==="6100"&&line.credit===350),"the transfer reverses the original expense classification without editing its posted source journal");
  assert.equal(partnerTransferJournal.lines.some(line=>line.accountCode==="1220"),false,"the original custody credit remains as the cash reduction already recorded by the source journal");
  assert.equal(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/active"),true);
  assert.deepEqual(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/attachmentsManifest"),attachmentsManifest);
  assert.ok(read("partyLedger/partnerCurrentAccount/"+haithamUid+"/"+transferMonth),"partner account subledger receives the reclassification only after approval");
  const partnerLedgerAfterTransfer=Object.values(read("partyLedger/partnerCurrentAccount/"+haithamUid+"/"+transferMonth)||{});
  assert.equal(partnerLedgerAfterTransfer.reduce((sum,row)=>sum+row.credit-row.debit,0),-350,"personal withdrawals create a debit balance in partner current");
  const custodyLedgerAfterTransfer=Object.values(read("partyLedger/employeeCustody/"+haithamUid+"/"+sourceMonth)||{});
  assert.equal(custodyLedgerAfterTransfer.reduce((sum,row)=>sum+row.debit-row.credit,0),-350,"the source custody credit remains intact and is not duplicated by the partner-current correction");
  const currentListing=await invoke("GET","?resource=partnerCurrentAccounts");
  assert.equal(currentListing.items.find(item=>item.uid===haithamUid).transactions.length,1);

  const returned=await invoke("POST","",{action:"transferPartnerCurrentAccount",ownerUid:haithamUid,transactionId,direction:"toCustody"});
  assert.equal(returned.status,"pending_review");
  assert.equal(read("documents/"+returned.journalId+"/status"),"pending_review");
  assert.equal(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/active"),true,"the movement remains in current account until reverse approval");
  assert.deepEqual(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/attachmentsManifest"),attachmentsManifest);
  const approvedReturn=await invoke("POST","",{action:"review",id:returned.journalId,decision:"approve",reason:"Approve return to personal custody"});
  assert.equal(approvedReturn.status,"posted");
  assert.equal(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/active"),false);
  assert.deepEqual(read("cashCustodies/"+haithamUid+"/transactions/"+transactionId+"/attachmentsManifest"),attachmentsManifest);
  const partnerLedgerPeriods=read("partyLedger/partnerCurrentAccount/"+haithamUid)||{};
  const partnerLedgerAfterReturn=Object.values(partnerLedgerPeriods).flatMap(monthRows=>Object.values(monthRows||{}));
  assert.equal(partnerLedgerAfterReturn.reduce((sum,row)=>sum+row.credit-row.debit,0),0,"returning the row fully reverses the partner current-account balance across periods");
  const custodyLedgerAfterReturn=Object.values(read("partyLedger/employeeCustody/"+haithamUid+"/"+sourceMonth)||{});
  assert.equal(custodyLedgerAfterReturn.reduce((sum,row)=>sum+row.debit-row.credit,0),-350,"reversing the partner-current reclassification restores the original expense while preserving the source custody credit");
  const finalListing=await invoke("GET","?resource=partnerCurrentAccounts");
  assert.equal(finalListing.items.find(item=>item.uid===haithamUid).transactions.length,0);
  assert.equal(read("journals/"+transferred.journalId).status,"posted");
  assert.equal(read("journals/"+returned.journalId).status,"posted");

  const thabetTransactionId="PARTNER-THABET-CUSTODY-01";
  write("cashCustodies/"+thabetUid+"/transactions/"+thabetTransactionId,{
    id:thabetTransactionId,ownerUid:thabetUid,bookScope:"personal",type:"expense",amount:125,currency:"EGP",
    date:"2026-11-20",description:"Thabet partner expense",reference:"PC-TH-001",status:"approved",
    createdBy:thabetUid,createdByName:"Thabet Rabea"
  });
  const thabetDraft=await invoke("POST","",{action:"submitCashCustodyJournal",ownerUid:thabetUid,transactionId:thabetTransactionId});
  assert.equal(thabetDraft.status,"pending_review");
  const thabetJournalApproval=await invoke("POST","",{action:"review",id:thabetDraft.id,decision:"approve"});
  assert.equal(thabetJournalApproval.status,"posted");
  const thabetTransfer=await invoke("POST","",{action:"transferPartnerCurrentAccount",ownerUid:thabetUid,transactionId:thabetTransactionId,direction:"toCurrent"});
  const thabetTransferMonth=String(read("documents/"+thabetTransfer.journalId+"/date")).slice(0,7);
  assert.equal(thabetTransfer.accountCode,"3202","the exact active email must use Thabet account 3202");
  const thabetTransferApproval=await invoke("POST","",{action:"review",id:thabetTransfer.journalId,decision:"approve"});
  assert.equal(thabetTransferApproval.status,"posted");
  assert.equal(read("cashCustodies/"+thabetUid+"/transactions/"+thabetTransactionId+"/partnerCurrentAccountTransfer/active"),true);
  assert.ok(read("partyLedger/partnerCurrentAccount/"+thabetUid+"/"+thabetTransferMonth));
  assert.equal(read("partyLedger/partnerCurrentAccount/"+inactiveThabetUid+"/2026-11"),null,"the inactive duplicate account must never receive Thabet's partner balance");

  const bulkRows=[
    {id:"PARTNER-THABET-BULK-RECEIPT",type:"receipt",amount:90000,description:"Bulk receipt movement",attachmentsManifest:{fileIds:["BULK-RECEIPT-ATTACHMENT"]}},
    {id:"PARTNER-THABET-BULK-EXPENSE",type:"expense",amount:45000,description:"Bulk expense movement",attachmentsManifest:{fileIds:["BULK-EXPENSE-ATTACHMENT"]}}
  ];
  for(const row of bulkRows){
    write("cashCustodies/"+thabetUid+"/transactions/"+row.id,{
      ...row,ownerUid:thabetUid,bookScope:"personal",currency:"EGP",date:"2026-11-20",reference:row.id,
      status:"approved",createdBy:thabetUid,createdByName:"Thabet Rabea"
    });
    const sourceDraft=await invoke("POST","",{action:"submitCashCustodyJournal",ownerUid:thabetUid,transactionId:row.id});
    assert.equal(sourceDraft.status,"pending_review");
    const sourceApproval=await invoke("POST","",{action:"review",id:sourceDraft.id,decision:"approve"});
    assert.equal(sourceApproval.status,"posted");
  }

  const bulkToCurrent=await invoke("POST","",{action:"transferPartnerCurrentAccountBulk",ownerUid:thabetUid,direction:"toCurrent",transactionIds:bulkRows.map(row=>row.id)});
  assert.equal(bulkToCurrent.status,"pending_review");
  assert.equal(bulkToCurrent.accountCode,"3202");
  assert.equal(bulkToCurrent.submitted,2);
  assert.equal(bulkToCurrent.failed,0);
  assert.equal(bulkToCurrent.totalAmount,135000);
  assert.equal(bulkToCurrent.journalIds.length,2);
  for(const row of bulkRows){
    assert.equal(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/partnerCurrentAccountTransfer/pending"),true);
    assert.notEqual(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/partnerCurrentAccountTransfer/active"),true);
    assert.deepEqual(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/attachmentsManifest"),row.attachmentsManifest);
  }
  for(const journalId of bulkToCurrent.journalIds){
    const result=await invoke("POST","",{action:"review",id:journalId,decision:"approve"});
    assert.equal(result.status,"posted");
  }
  for(const row of bulkRows)assert.equal(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/partnerCurrentAccountTransfer/active"),true);

  const bulkToCustody=await invoke("POST","",{action:"transferPartnerCurrentAccountBulk",ownerUid:thabetUid,direction:"toCustody",transactionIds:bulkRows.map(row=>row.id)});
  assert.equal(bulkToCustody.submitted,2);
  assert.equal(bulkToCustody.failed,0);
  assert.equal(bulkToCustody.totalAmount,135000);
  for(const row of bulkRows)assert.equal(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/partnerCurrentAccountTransfer/active"),true,"reverse transfer must wait for approval");
  for(const journalId of bulkToCustody.journalIds){
    const result=await invoke("POST","",{action:"review",id:journalId,decision:"approve"});
    assert.equal(result.status,"posted");
  }
  for(const row of bulkRows){
    assert.equal(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/partnerCurrentAccountTransfer/active"),false);
    assert.deepEqual(read("cashCustodies/"+thabetUid+"/transactions/"+row.id+"/attachmentsManifest"),row.attachmentsManifest);
  }
});


test("partner current accounts include legacy personal rows with missing bookScope", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid="PARTNER-HAITHAM-TEST";
  const transactionId="PARTNER-LEGACY-SCOPE-ROW";
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid,type:"expense",amount:275,currency:"EGP",
    date:"2026-11-21",description:"Legacy personal custody row without bookScope",
    status:"approved",
    partnerCurrentAccountTransfer:{active:true,pending:false,lastDirection:"toCurrent",lastJournalId:"LEGACY-SCOPE-TRANSFER"}
  });
  const listing=await invoke("GET","?resource=partnerCurrentAccounts");
  const partner=listing.items.find(item=>item.uid===ownerUid);
  assert.ok(partner,"the partner account should resolve");
  assert.ok(partner.transactions.some(item=>item.id===transactionId),"a legacy personal row without bookScope must be listed consistently with the repair action");
});

test("legacy partner-current expense transfers can be corrected safely through review without rewriting posted source journals", async () => {
  await invoke("GET","?resource=bootstrap");
  const ownerUid="PARTNER-LEGACY-REPAIR-01",transactionId="PARTNER-LEGACY-EXPENSE-01";
  const sourceJournalId="PARTNER-LEGACY-SOURCE-JOURNAL-01",transferJournalId="PARTNER-LEGACY-TRANSFER-JOURNAL-01";
  write("users/"+ownerUid,{uid:ownerUid,status:"active",role:"user",username:"haitham Ibrahim mahmoud",fullName:"Haitham Legacy Test"});
  const sourceJournal={
    id:sourceJournalId,type:"journal",date:"2026-11-19",description:"Original personal custody expense",
    sourceType:"cashCustody",sourceId:ownerUid+"--"+transactionId,status:"posted",
    lines:[
      {accountCode:"6100",debit:100,credit:0,description:"Personal expense"},
      {accountCode:"1220",debit:0,credit:100,description:"Personal expense",partyType:"employeeCustody",partyId:ownerUid}
    ]
  };
  const transferJournal={
    id:transferJournalId,type:"journal",date:"2026-11-20",description:"Legacy partner transfer",
    sourceType:"partnerCurrentAccountTransfer",sourceId:ownerUid+"--"+transactionId+"--OLD-TRANSFER",
    transferDirection:"toCurrent",status:"posted",
    lines:[
      {accountCode:"3201",debit:0,credit:100,description:"Old partner current transfer",partyType:"partnerCurrentAccount",partyId:ownerUid},
      {accountCode:"1220",debit:100,credit:0,description:"Old custody clearing",partyType:"employeeCustody",partyId:ownerUid}
    ]
  };
  write("journals/"+sourceJournalId,sourceJournal);
  write("journals/"+transferJournalId,transferJournal);
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid,bookScope:"personal",type:"expense",amount:100,currency:"EGP",
    date:"2026-11-19",description:"Personal expense incorrectly shown as company expense",
    reference:"LEGACY-PC-01",status:"approved",financialJournalId:sourceJournalId,
    partnerCurrentAccountTransfer:{active:true,pending:false,lastDirection:"toCurrent",lastJournalId:transferJournalId}
  });

  const submitted=await invoke("POST","",{action:"repairPartnerCurrentAccountExpenseTransfers",ownerUid});
  assert.equal(submitted.submitted,1,"one exact legacy personal-expense transfer should be sent for review");
  assert.equal(submitted.failed,0);
  assert.equal(submitted.totalAmount,100);
  const correctionId=submitted.journalIds[0],correction=read("documents/"+correctionId);
  const correctionMonth=String(correction.date||"").slice(0,7);
  assert.equal(correction.status,"pending_review");
  assert.equal(correction.sourceType,"partnerCurrentAccountExpenseCorrection");
  assert.equal(read("reviewQueue/"+correctionId).status,"pending_review");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId"),correctionId);
  const debit=correction.lines.reduce((sum,line)=>sum+Number(line.debit||0),0);
  const credit=correction.lines.reduce((sum,line)=>sum+Number(line.credit||0),0);
  assert.equal(debit,200,"the correction reverses the old partner credit and establishes a debit partner balance");
  assert.equal(credit,200,"the correction reverses the old custody clearing and the expense debit");
  assert.equal(read("journals/"+sourceJournalId).status,"posted","the original source journal remains untouched");
  assert.equal(read("journals/"+transferJournalId).status,"posted","the original transfer journal remains untouched");

  const approved=await invoke("POST","",{action:"review",id:correctionId,decision:"approve",reason:"Correct personal withdrawal classification"});
  assert.equal(approved.status,"posted");
  assert.equal(read("journals/"+correctionId).status,"posted");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/expenseCorrectionStatus"),"posted");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/transferTreatment"),"personalWithdrawal");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/expenseCorrectionPendingJournalId"),null);
  assert.equal(read("ledger/6100/"+correctionMonth+"/"+correctionId+"_4").credit,100,"the correction posts the credit that removes the personal amount from operating expenses");
  const secondRun=await invoke("POST","",{action:"repairPartnerCurrentAccountExpenseTransfers",ownerUid});
  assert.equal(secondRun.submitted,0,"a corrected movement must not create a duplicate correction journal");
  assert.equal(secondRun.skipped,1);
});

test("approved custody movement can be reassigned to another employee custody through journal review", async () => {
  await invoke("GET","?resource=bootstrap");
  const sourceUid="custody-transfer-source";
  const destinationUid="custody-transfer-destination";
  const transactionId="CUSTODY-TRANSFER-REVIEW-01";
  const sourceJournalId="CUSTODY-TRANSFER-SOURCE-JOURNAL-01";
  write("users/"+sourceUid,{uid:sourceUid,fullName:"Source Employee",status:"active"});
  write("users/"+destinationUid,{uid:destinationUid,fullName:"Receiving Employee",status:"active"});
  write("journals/"+sourceJournalId,{
    id:sourceJournalId,type:"journal",status:"posted",date:"2026-11-20",
    lines:[
      {accountCode:"1220",debit:250,credit:0,partyType:"employeeCustody",partyId:sourceUid,description:"Original custody"},
      {accountCode:"1110",debit:0,credit:250,description:"Cash issued"}
    ]
  });
  write("cashCustodies/"+sourceUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid:sourceUid,bookScope:"personal",type:"receipt",amount:250,currency:"EGP",
    date:"2026-11-20",description:"Approved custody movement",status:"approved",
    financialJournalId:sourceJournalId,attachmentsManifest:{fileIds:["custody-file-01"]}
  });
  const preview=await invoke("POST","",{
    action:"transferCashCustodyMovement",ownerUid:sourceUid,transactionId,destinationOwnerUid:destinationUid,previewOnly:true
  });
  assert.equal(preview.status,"preview");
  assert.equal(preview.preview.lines.length,2);
  assert.equal(preview.preview.balance.difference,0);
  assert.equal(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/cashCustodyTransfer/pending"),null,"preview must not lock or change the source movement");
  assert.equal(read("reviewQueue/"+preview.preview.id),null,"preview must not create a review item");
  assert.equal(read("documents/"+preview.preview.id),null,"preview must not persist a journal document");
  const submitted=await invoke("POST","",{
    action:"transferCashCustodyMovement",ownerUid:sourceUid,transactionId,destinationOwnerUid:destinationUid
  });
  assert.equal(submitted.status,"pending_review");
  assert.equal(read("documents/"+submitted.journalId).status,"pending_review");
  assert.ok(read("reviewQueue/"+submitted.journalId));
  assert.equal(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/cashCustodyTransfer/pending"),true);
  assert.notEqual(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/cashCustodyTransfer/active"),true);
  assert.equal(read("cashCustodies/"+destinationUid+"/transactions/"+read("documents/"+submitted.journalId+"/custodyMirrorId")+"/status"),"transfer_pending");
  assert.deepEqual(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/attachmentsManifest"),{fileIds:["custody-file-01"]});
  const approved=await invoke("POST","",{action:"review",id:submitted.journalId,decision:"approve"});
  assert.equal(approved.status,"posted");
  assert.equal(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/cashCustodyTransfer/active"),true);
  assert.equal(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/cashCustodyTransfer/pending"),false);
  const mirrorId=read("documents/"+submitted.journalId+"/custodyMirrorId");
  assert.equal(read("cashCustodies/"+destinationUid+"/transactions/"+mirrorId+"/status"),"approved");
  assert.equal(read("journals/"+submitted.journalId).status,"posted");
  assert.deepEqual(read("cashCustodies/"+sourceUid+"/transactions/"+transactionId+"/attachmentsManifest"),{fileIds:["custody-file-01"]});
});


test("period reports recover posted journals missing from period, GL, party and cost-center indexes", async () => {
  write("settings/accountingStartMonth","2026-10");
  const journalId="POSTED-WITH-MISSING-INDEXES";
  const journal={
    id:journalId,number:"JE-202611-INDEX-REPAIR",type:"journal",date:"2026-11-18",
    description:"Purchase stock with VAT and supplier payable",reference:"PUR-INDEX-REPAIR",
    sourceType:"invoice",sourceId:"PURCHASE-DOC-INDEX-REPAIR",status:"posted",
    lines:[
      {accountCode:"1300",debit:5000,credit:0,description:"Stock purchase",itemCode:"ITEM-INDEX",quantity:5,warehouseCode:"default",costCenterId:"CC-INDEX"},
      {accountCode:"1410",debit:700,credit:0,description:"Input VAT"},
      {accountCode:"281",debit:0,credit:5700,description:"Supplier payable",partyType:"vendor",partyId:"VENDOR-INDEX",costCenterId:"CC-INDEX"}
    ]
  };
  journal.postedAt=1234567890000;
  write("journals/"+journalId,journal);

  const report=await invoke("GET","?resource=periods&from=2026-11&to=2026-11");
  const selected=Object.values(report.entries["2026-11"]||{});
  const cumulative=Object.values(report.balanceEntries["2026-11"]||{});
  assert.equal(selected.filter(item=>item.id===journalId).length,1,"canonical posted journal appears once in period activity");
  assert.equal(cumulative.filter(item=>item.id===journalId).length,1,"canonical posted journal appears once in cumulative balances");
  assert.equal(read("periods/2026-11/entries/"+journalId).status,"posted","missing monthly index is restored");
  assert.equal(read("ledger/1300/2026-11/"+journalId+"_1").debit,5000,"inventory GL ledger line is rebuilt");
  assert.equal(read("ledger/1410/2026-11/"+journalId+"_2").debit,700,"input VAT GL ledger line is rebuilt");
  assert.equal(read("ledger/281/2026-11/"+journalId+"_3").credit,5700,"supplier control ledger line is rebuilt");
  assert.equal(read("partyLedger/vendor/VENDOR-INDEX/2026-11/"+journalId+"_3").credit,5700,"supplier subledger line is rebuilt");
  assert.equal(read("costLedger/CC-INDEX/2026-11/"+journalId+"_1").debit,5000,"cost-center ledger line is rebuilt");
  assert.equal(read("sourceLocks/invoice_PURCHASE-DOC-INDEX-REPAIR/postedAt"),1234567890000,"index rebuilding must preserve the original posting time rather than resetting it on every report load");
  const recovered=selected.find(item=>item.id===journalId);
  const debit=(recovered.lines||[]).reduce((sum,line)=>sum+Number(line.debit||0),0);
  const credit=(recovered.lines||[]).reduce((sum,line)=>sum+Number(line.credit||0),0);
  assert.equal(debit,credit,"recovered posting remains balanced");
});

test("supplier and customer statements fall back to posted journal lines when subledger index is missing", async () => {
  const vendorJournalId="VENDOR-STATEMENT-FALLBACK";
  write("journals/"+vendorJournalId,{
    id:vendorJournalId,number:"JE-202611-VENDOR-FALLBACK",type:"journal",date:"2026-11-19",
    description:"Supplier invoice",status:"posted",
    lines:[
      {accountCode:"281",debit:0,credit:8600,partyType:"vendor",partyId:"VENDOR-FALLBACK",description:"Supplier payable"},
      {accountCode:"1300",debit:8600,credit:0,description:"Stock"}
    ]
  });
  const vendor=await invoke("GET","?resource=party&type=vendor&id=VENDOR-FALLBACK");
  const vendorRows=Object.values(vendor.entries["2026-11"]||{});
  assert.equal(vendorRows.length,1);
  assert.equal(vendorRows[0].accountCode,"281");
  assert.equal(vendorRows[0].credit,8600);

  const customerJournalId="CUSTOMER-STATEMENT-FALLBACK";
  write("journals/"+customerJournalId,{
    id:customerJournalId,number:"JE-202611-CUSTOMER-FALLBACK",type:"journal",date:"2026-11-20",
    description:"Customer invoice",status:"posted",
    lines:[
      {accountCode:"1210",debit:4200,credit:0,partyType:"customer",partyId:"CUSTOMER-FALLBACK",description:"Customer receivable"},
      {accountCode:"4100",debit:0,credit:4200,description:"Sales"}
    ]
  });
  const customer=await invoke("GET","?resource=party&type=customer&id=CUSTOMER-FALLBACK");
  const customerRows=Object.values(customer.entries["2026-11"]||{});
  assert.equal(customerRows.length,1);
  assert.equal(customerRows[0].accountCode,"1210");
  assert.equal(customerRows[0].debit,4200);
});


test("initial accounting month also discovers older posted entries stored only in period indexes", async () => {
  write("settings/accountingStartMonth",null);
  write("periods/2020-02/entries/LEGACY-PERIOD-ONLY",{
    id:"LEGACY-PERIOD-ONLY",date:"2020-02-14",status:"posted",
    lines:[{accountCode:"1110",debit:75,credit:0},{accountCode:"3100",debit:0,credit:75}]
  });
  await invoke("GET","?resource=bootstrap");
  assert.equal(read("settings/accountingStartMonth"),"2020-02","legacy period-only history must not be excluded from cumulative financial statements");
});


test("supplier payment settles canonical posted payable even when partyLedger index is missing", async () => {
  await invoke("GET","?resource=bootstrap");
  write("parties/VENDOR-NO-SUBLEDGER",{code:"VENDOR-NO-SUBLEDGER",name:"Supplier without index",partyType:"vendor",active:true});
  write("documents/VENDOR-OPEN-DOC-NO-SUBLEDGER",{
    id:"VENDOR-OPEN-DOC-NO-SUBLEDGER",type:"invoice",invoiceType:"purchase",
    partyId:"VENDOR-NO-SUBLEDGER",partyName:"Supplier without index",status:"posted"
  });
  write("journals/VENDOR-OPEN-PAYABLE-NO-SUBLEDGER",{
    id:"VENDOR-OPEN-PAYABLE-NO-SUBLEDGER",number:"JE-202611-VENDOR-OPEN",type:"journal",
    date:"2026-11-18",description:"Existing supplier payable",sourceType:"invoice",
    sourceId:"VENDOR-OPEN-DOC-NO-SUBLEDGER",status:"posted",
    lines:[
      {accountCode:"281",debit:0,credit:900},
      {accountCode:"1300",debit:900,credit:0}
    ]
  });
  const payment=await invoke("POST","",{
    action:"submitCash",movementType:"supplier_payment",date:"2026-11-19",amount:500,
    currency:"EGP",partyId:"VENDOR-NO-SUBLEDGER",partyName:"Supplier without index",
    cashAccountCode:"1110",description:"Settle supplier payable"
  });
  const posted=await invoke("POST","",{action:"review",id:payment.id,decision:"approve",reason:"test settlement"});
  assert.equal(posted.status,"posted");
  const journal=read("journals/"+posted.journalId);
  assert.ok(journal.lines.some(line=>line.accountCode==="281"&&line.debit===500&&line.partyId==="VENDOR-NO-SUBLEDGER"),"payment must settle the canonical vendor payable");
  assert.equal(journal.lines.some(line=>line.accountCode==="1240"&&line.debit>0),false,"payment must not be misclassified as an advance when the stored subledger index is missing");
});


test("inventory endpoint returns persisted warehouse balances and stock movements", async () => {
  const balance={quantity:8,value:7892,averageCost:986.5,updatedAt:123456789};
  const movement={id:"INV-MOVEMENT-7892",date:"2026-11-18",kind:"purchase",itemCode:"ITEM-7892",warehouseCode:"default",quantity:8,unitCost:986.5,value:7892,journalId:"INV-JOURNAL-7892"};
  write("inventory/balances/default/ITEM-7892",balance);
  write("inventory/movements/INV-MOVEMENT-7892",movement);
  const result=await invoke("GET","?resource=inventory");
  assert.deepEqual(result.items.balances.default["ITEM-7892"],balance,"warehouse balance must be returned to the financial UI");
  assert.deepEqual(result.items.movements["INV-MOVEMENT-7892"],movement,"stock movement must be returned with its journal link");
});


test("period reports include older posted journals even if accountingStartMonth was saved later", async () => {
  write("settings/accountingStartMonth","2026-11");
  const oldJournal={id:"OLD-INVOICE-JOURNAL",type:"journal",date:"2026-08-19",status:"posted",sourceType:"invoice",sourceId:"OLD-INVOICE-DOC",lines:[{accountCode:"1300",debit:1200,credit:0},{accountCode:"1410",debit:168,credit:0},{accountCode:"281",debit:0,credit:1368,partyType:"vendor",partyId:"OLD-VENDOR"}]};
  write("journals/OLD-INVOICE-JOURNAL",oldJournal);
  const result=await invoke("GET","?resource=periods&from=2026-11&to=2026-11");
  assert.equal(result.accountingStartMonth,"2026-08","the cumulative report dynamically starts from the earliest actually posted journal");
  assert.ok(result.balanceEntries["2026-08"]["OLD-INVOICE-JOURNAL"],"the older invoice journal is included in cumulative balances");
  assert.equal(read("ledger/1300/2026-08/OLD-INVOICE-JOURNAL_1").debit,1200,"the historic inventory ledger line is rebuilt");
  assert.equal(read("partyLedger/vendor/OLD-VENDOR/2026-08/OLD-INVOICE-JOURNAL_3").credit,1368,"the historic supplier subledger line is rebuilt");
});

test("deleting a posted invoice-source journal directly cancels its source and removes linked stock, ledger and audit effects", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="INVOICE-SOURCE-DELETE-01",journalId="INVOICE-SOURCE-JOURNAL-DELETE-01";
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-11-18",number:"PUR-DELETE-SOURCE-01",partyId:"VENDOR-DELETE-SOURCE",fingerprint:"FP-DELETE-SOURCE",totals:{net:1000,vat:140,total:1140},lines:[{description:"Stock item",kind:"stock",itemCode:"ITEM-DELETE-SOURCE",quantity:2,unitPrice:500}],journalId});
  write("journals/"+journalId,{id:journalId,status:"posted",date:"2026-11-18",sourceType:"invoice",sourceId:invoiceId,lines:[{accountCode:"1300",debit:1000,credit:0},{accountCode:"1410",debit:140,credit:0},{accountCode:"281",debit:0,credit:1140,partyType:"vendor",partyId:"VENDOR-DELETE-SOURCE"}]});
  write("inventory/balances/default/ITEM-DELETE-SOURCE",{quantity:2,value:1000,averageCost:500});
  write("inventory/movements/MOV-DELETE-SOURCE",{id:"MOV-DELETE-SOURCE",date:"2026-11-18",invoiceId,journalId,itemCode:"ITEM-DELETE-SOURCE",warehouseCode:"default",kind:"purchase",quantity:2,unitCost:500,value:1000,createdAt:100});
  write("sourceLocks/invoice_"+invoiceId,{journalId});
  write("documentFingerprints/FP-DELETE-SOURCE",{documentId:invoiceId});
  const result=await invoke("POST","",{action:"deleteJournal",id:journalId,reason:"wrong invoice"});
  assert.equal(result.deleted,true);
  assert.equal(result.reversalRequested,undefined,"source deletion must not queue a reversing journal for review");
  assert.equal(read("journals/"+journalId),null);
  assert.equal(read("documents/"+journalId),null);
  assert.equal(read("documents/"+invoiceId+"/status"),"cancelled");
  assert.equal(read("documents/"+invoiceId+"/accountingStatus"),"cancelled");
  assert.equal(read("sourceLocks/invoice_"+invoiceId),null);
  assert.equal(read("documentFingerprints/FP-DELETE-SOURCE"),null);
  assert.equal(read("inventory/balances/default/ITEM-DELETE-SOURCE").quantity,0);
  assert.equal(read("inventory/balances/default/ITEM-DELETE-SOURCE").value,0);
  assert.equal(read("inventory/movements/MOV-DELETE-SOURCE/cancelledByJournalDeletion"),true);
  assert.equal(read("inventory/movements/MOV-DELETE-SOURCE/reversedByJournalId"),"DELETED_"+journalId);
  assert.equal(read("periods/2026-11/entries/"+journalId),null);
  assert.equal(read("ledger/1300/2026-11/"+journalId+"_1"),null);
  assert.equal(read("partyLedger/vendor/VENDOR-DELETE-SOURCE/2026-11/"+journalId+"_3"),null);
  assert.ok(Object.values(read("audit")||{}).some(item=>item&&item.action==="delete_linked_journal_chain"&&item.documentId===journalId&&item.snapshot));
});

test("deleting an original journal removes its posted reversing journal and both ledger impacts", async () => {
  await invoke("GET","?resource=bootstrap");
  const originalId="CHAIN-ORIGINAL-DELETE-01",reversalId="CHAIN-REVERSAL-DELETE-01";
  const originalLines=[{accountCode:"6100",debit:100,credit:0},{accountCode:"1110",debit:0,credit:100}];
  const reversalLines=[{accountCode:"6100",debit:0,credit:100},{accountCode:"1110",debit:100,credit:0}];
  write("journals/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"manual",reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("documents/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"manual",reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("journals/"+reversalId,{id:reversalId,type:"journal",status:"posted",date:"2026-11-19",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  write("documents/"+reversalId,{id:reversalId,type:"journal",status:"posted",date:"2026-11-19",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  write("periods/2026-11/entries/"+originalId,{id:originalId,status:"posted",date:"2026-11-18"});
  write("periods/2026-11/entries/"+reversalId,{id:reversalId,status:"posted",date:"2026-11-19"});
  write("ledger/6100/2026-11/"+originalId+"_1",{accountCode:"6100",debit:100,credit:0});
  write("ledger/1110/2026-11/"+originalId+"_2",{accountCode:"1110",debit:0,credit:100});
  write("ledger/6100/2026-11/"+reversalId+"_1",{accountCode:"6100",debit:0,credit:100});
  write("ledger/1110/2026-11/"+reversalId+"_2",{accountCode:"1110",debit:100,credit:0});
  const result=await invoke("POST","",{action:"deleteJournal",id:originalId,reason:"delete original and reversal"});
  assert.equal(result.deleted,true);
  assert.deepEqual(new Set(result.deletedIds),new Set([originalId,reversalId]));
  assert.equal(result.linkedJournalsDeleted,1);
  for(const id of [originalId,reversalId]){
    assert.equal(read("documents/"+id),null);
    assert.equal(read("journals/"+id),null);
    assert.equal(read("reviewQueue/"+id),null);
    assert.equal(read("periods/2026-11/entries/"+id),null);
  }
  assert.equal(read("ledger/6100/2026-11/"+originalId+"_1"),null);
  assert.equal(read("ledger/1110/2026-11/"+originalId+"_2"),null);
  assert.equal(read("ledger/6100/2026-11/"+reversalId+"_1"),null);
  assert.equal(read("ledger/1110/2026-11/"+reversalId+"_2"),null);
  const auditRows=Object.values(read("audit")||{}).filter(row=>row&&row.action==="delete_linked_journal_chain");
  assert.ok(auditRows.some(row=>row.documentId===originalId&&row.snapshot));
  assert.ok(auditRows.some(row=>row.documentId===reversalId&&row.snapshot));
});

test("deleting an invoice and its already-posted reversing journal does not change stock twice", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="INVOICE-ALREADY-REVERSED-DELETE",originalId="INVOICE-ORIGINAL-ALREADY-REVERSED",reversalId="INVOICE-REVERSAL-ALREADY-REVERSED";
  const originalLines=[{accountCode:"1300",debit:1000,credit:0},{accountCode:"281",debit:0,credit:1000,partyType:"vendor",partyId:"VENDOR-ALREADY-REVERSED"}];
  const reversalLines=[{accountCode:"1300",debit:0,credit:1000},{accountCode:"281",debit:1000,credit:0,partyType:"vendor",partyId:"VENDOR-ALREADY-REVERSED"}];
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"purchase",status:"reversed",date:"2026-11-12",number:"PUR-ALREADY-REVERSED",partyId:"VENDOR-ALREADY-REVERSED",lines:[{description:"Stock",kind:"stock",itemCode:"ITEM-ALREADY-REVERSED",quantity:2,unitPrice:500}],journalId:originalId,reversedByJournalId:reversalId});
  // Source-generated and linked posted entries can be stored only in journals/ without type.
  write("journals/"+originalId,{id:originalId,status:"posted",date:"2026-11-12",sourceType:"invoice",sourceId:invoiceId,reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("journals/"+reversalId,{id:reversalId,status:"posted",date:"2026-11-13",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  write("inventory/balances/default/ITEM-ALREADY-REVERSED",{quantity:3,value:1500,averageCost:500});
  write("inventory/movements/MOV-ALREADY-REVERSED",{id:"MOV-ALREADY-REVERSED",date:"2026-11-12",invoiceId,journalId:originalId,itemCode:"ITEM-ALREADY-REVERSED",warehouseCode:"default",kind:"purchase",quantity:2,unitCost:500,value:1000,reversedByJournalId:reversalId,createdAt:100});
  const result=await invoke("POST","",{action:"deleteJournal",id:originalId,reason:"remove invoice and its posted reversal"});
  assert.equal(result.deleted,true);
  assert.deepEqual(new Set(result.deletedIds),new Set([originalId,reversalId]));
  assert.equal(read("documents/"+invoiceId+"/status"),"cancelled");
  assert.equal(read("journals/"+originalId),null);
  assert.equal(read("journals/"+reversalId),null);
  assert.equal(read("inventory/balances/default/ITEM-ALREADY-REVERSED").quantity,3,"stock should stay at the pre-invoice quantity after both entries are removed");
  assert.equal(read("inventory/balances/default/ITEM-ALREADY-REVERSED").value,1500,"stock value should not be reduced twice");
  assert.equal(read("inventory/movements/MOV-ALREADY-REVERSED/cancelledByJournalDeletion"),true);
  assert.ok(result.inventoryWarnings.some(message=>message.includes("دون إعادة تعديل رصيد المخزون")));
});

test("deleting a reversing journal from its own row also deletes the original journal", async () => {
  await invoke("GET","?resource=bootstrap");
  const originalId="CHAIN-ORIGINAL-DELETE-02",reversalId="CHAIN-REVERSAL-DELETE-02";
  const originalLines=[{accountCode:"6200",debit:75,credit:0},{accountCode:"1110",debit:0,credit:75}];
  const reversalLines=[{accountCode:"6200",debit:0,credit:75},{accountCode:"1110",debit:75,credit:0}];
  write("journals/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-17",sourceType:"manual",reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("journals/"+reversalId,{id:reversalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  write("documents/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-17",sourceType:"manual",reversalJournalId:reversalId,reversedByJournalId:reversalId,lines:originalLines});
  write("documents/"+reversalId,{id:reversalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"manual",reversalOf:originalId,lines:reversalLines});
  const result=await invoke("POST","",{action:"deleteJournal",id:reversalId,reason:"delete from reversing row"});
  assert.equal(result.deleted,true);
  assert.deepEqual(new Set(result.deletedIds),new Set([originalId,reversalId]));
  assert.equal(read("journals/"+originalId),null);
  assert.equal(read("journals/"+reversalId),null);
  assert.equal(read("documents/"+originalId),null);
  assert.equal(read("documents/"+reversalId),null);
});

test("deleting an original journal also deletes a pending reversal from the review queue", async () => {
  await invoke("GET","?resource=bootstrap");
  const originalId="CHAIN-ORIGINAL-DELETE-03",reversalId="CHAIN-PENDING-REVERSAL-DELETE-03";
  const lines=[{accountCode:"6100",debit:25,credit:0},{accountCode:"1110",debit:0,credit:25}];
  write("journals/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-16",sourceType:"manual",reversalJournalId:reversalId,lines});
  write("documents/"+originalId,{id:originalId,type:"journal",status:"posted",date:"2026-11-16",sourceType:"manual",reversalJournalId:reversalId,lines});
  write("documents/"+reversalId,{id:reversalId,type:"journal",status:"pending_review",date:"2026-11-20",sourceType:"manual",reversalOf:originalId,lines:lines.map(line=>({...line,debit:line.credit,credit:line.debit}))});
  write("reviewQueue/"+reversalId,{id:reversalId,status:"pending_review"});
  const result=await invoke("POST","",{action:"deleteJournal",id:originalId,reason:"remove original and pending reversal"});
  assert.equal(result.deleted,true);
  assert.deepEqual(new Set(result.deletedIds),new Set([originalId,reversalId]));
  assert.equal(read("journals/"+originalId),null);
  assert.equal(read("documents/"+originalId),null);
  assert.equal(read("documents/"+reversalId),null);
  assert.equal(read("reviewQueue/"+reversalId),null);
});

test("deleting a source invoice journal is not blocked by later stock movements and reports the negative stock impact", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="INVOICE-SOURCE-DELETE-LATER-01",journalId="INVOICE-SOURCE-JOURNAL-DELETE-LATER-01";
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-11-10",number:"PUR-DELETE-LATER-01",partyId:"VENDOR-DELETE-LATER",lines:[{description:"Stock item",kind:"stock",itemCode:"ITEM-DELETE-LATER",quantity:2,unitPrice:500}],journalId});
  write("journals/"+journalId,{id:journalId,status:"posted",date:"2026-11-10",sourceType:"invoice",sourceId:invoiceId,lines:[{accountCode:"1300",debit:1000,credit:0},{accountCode:"1410",debit:140,credit:0},{accountCode:"281",debit:0,credit:1140,partyType:"vendor",partyId:"VENDOR-DELETE-LATER"}]});
  write("inventory/balances/default/ITEM-DELETE-LATER",{quantity:1,value:500,averageCost:500});
  write("inventory/movements/MOV-DELETE-LATER-SOURCE",{id:"MOV-DELETE-LATER-SOURCE",date:"2026-11-10",invoiceId,journalId,itemCode:"ITEM-DELETE-LATER",warehouseCode:"default",kind:"purchase",quantity:2,unitCost:500,value:1000,createdAt:100});
  write("inventory/movements/MOV-DELETE-LATER-SALE",{id:"MOV-DELETE-LATER-SALE",date:"2026-11-11",invoiceId:"LATER-SALE",journalId:"LATER-SALE-JOURNAL",itemCode:"ITEM-DELETE-LATER",warehouseCode:"default",kind:"sale",quantity:-1,unitCost:500,value:-500,createdAt:200});
  const result=await invoke("POST","",{action:"deleteJournal",id:journalId,reason:"delete invoice with later stock movements"});
  assert.equal(result.deleted,true);
  assert.equal(result.reversalRequested,undefined);
  assert.ok(result.inventoryWarnings.some(message=>message.includes("رصيد سالب")));
  assert.equal(read("documents/"+invoiceId+"/status"),"cancelled");
  assert.equal(read("journals/"+journalId),null);
  assert.equal(read("inventory/balances/default/ITEM-DELETE-LATER").quantity,-1);
  assert.equal(read("inventory/balances/default/ITEM-DELETE-LATER").value,-500);
  assert.equal(read("inventory/movements/MOV-DELETE-LATER-SALE/cancelledByJournalDeletion"),null,"later sale movement is preserved");
});


test("bulk legacy journal import preserves long entries, source metadata, idempotence, and review-only posting", async () => {
  await invoke("GET","?resource=bootstrap");
  const batchId="PEST-LEGACY-TEST-V1";
  const longId="LEGACY_TEST_LONG_208";
  const correctionId="LEGACY_TEST_CORRECTION";
  const longLines=[];
  for(let index=0;index<104;index++){
    longLines.push({accountCode:"6100",description:index===0?"":"",debit:1,credit:0,costCenterId:"",projectCode:"",sourceLineNo:index*2+1,sourceAccountCode:"TEST-EXP",sourceAccountName:"مصروف تجريبي",sourceAnalyticCode:"",sourceAnalyticName:"",sourceAdditionalDescription:index===0?"Link":""});
    longLines.push({accountCode:"1110",description:"",debit:0,credit:1,costCenterId:"",projectCode:"",sourceLineNo:index*2+2,sourceAccountCode:"TEST-CASH",sourceAccountName:"نقدية",sourceAnalyticCode:"",sourceAnalyticName:"",sourceAdditionalDescription:""});
  }
  const correctionLines=[
    {accountCode:"6100",description:"",debit:25,credit:0,costCenterId:"",projectCode:"",sourceLineNo:9001,sourceAccountCode:"TEST-EXP",sourceAccountName:"مصروف تجريبي",sourceAnalyticCode:"",sourceAnalyticName:"",sourceAdditionalDescription:""},
    {accountCode:"1110",description:"",debit:0,credit:25,costCenterId:"",projectCode:"",sourceLineNo:9002,sourceAccountCode:"TEST-CASH",sourceAccountName:"نقدية",sourceAnalyticCode:"",sourceAnalyticName:"",sourceAdditionalDescription:""}
  ];
  const records=[
    {id:longId,number:"TEST-208 / 20261122",date:"2026-11-22",description:"",reference:"TEST-208",currency:"EGP",type:"journal",sourceType:"legacyImport",sourceJournalNumber:"TEST-208",sourceLineCount:208,sourceGroupKey:"TEST-208|2026-11-22",importBatchId:batchId,importSourceDigest:"test-long",sourceTotals:{debit:104,credit:104,difference:0},lines:longLines,needsCorrectionReasons:[],forceNeedsCorrection:false},
    {id:correctionId,number:"TEST-CORR / 20261122",date:"2026-11-22",description:"",reference:"TEST-CORR",currency:"EGP",type:"journal",sourceType:"legacyImport",sourceJournalNumber:"TEST-CORR",sourceLineCount:2,sourceGroupKey:"TEST-CORR|2026-11-22",importBatchId:batchId,importSourceDigest:"test-correction",sourceTotals:{debit:25,credit:25,difference:0},lines:correctionLines,needsCorrectionReasons:["ملاحظة مصدرية يجب تأكيدها قبل الاعتماد."],forceNeedsCorrection:true}
  ];
  const imported=await invoke("POST","",{action:"bulkImportJournals",batchId,journals:records});
  assert.equal(imported.created,2);
  assert.equal(imported.totalLines,210);
  assert.equal(read("documents/"+longId+"/lines").length,208,"all 208 source lines must be stored without the ordinary 100-line limit");
  assert.equal(read("documents/"+longId+"/status"),"pending_review");
  assert.equal(read("documents/"+correctionId+"/status"),"needs_correction");
  assert.equal(read("reviewQueue/"+correctionId),null,"a source-warning journal must not enter approval before acknowledgment");
  assert.equal(read("ledger/6100/2026-11/"+longId+"_1"),null,"importing a journal must not post to the General Ledger");
  assert.equal(read("documents/"+longId+"/lines/0/description"),"","blank primary descriptions remain blank");
  assert.equal(read("documents/"+longId+"/lines/0/sourceAdditionalDescription"),"Link","source metadata is preserved");
  const retry=await invoke("POST","",{action:"bulkImportJournals",batchId,journals:records});
  assert.equal(retry.created,0);
  assert.equal(retry.skipped,2,"re-running the same package must not create duplicates");

  const edited=await invoke("POST","",{action:"updateReviewJournal",id:correctionId,acknowledgeSourceWarnings:true,journal:{date:"2026-11-22",description:"",reference:"TEST-CORR"},lines:correctionLines});
  assert.equal(edited.status,"pending_review","the source warning must be explicitly acknowledged before the record joins approval");
  assert.equal(read("documents/"+correctionId+"/warnings").length,1,"source warning remains visible after acknowledgment");
  const approved=await invoke("POST","",{action:"review",id:correctionId,decision:"approve",reason:"reviewed test entry"});
  assert.equal(approved.status,"posted");
  assert.equal(read("ledger/6100/2026-11/"+correctionId+"_1").sourceLineNo,9001,"source row metadata must reach the ledger after approval");

  const approvedLong=await invoke("POST","",{action:"review",id:longId,decision:"approve",reason:"reviewed long test entry"});
  assert.equal(approvedLong.status,"posted");
  assert.equal(read("journals/"+longId+"/lines").length,208);
  assert.equal(read("ledger/1110/2026-11/"+longId+"_208").credit,1);
});


test("deleting a financial document attachment removes only its metadata and preserves the invoice", async () => {
  const documentId="ATTACHMENT-DELETE-API-TEST";
  write("documents/"+documentId,{
    id:documentId,type:"invoice",status:"pending_review",createdBy:claims.sub,number:"INV-ATT-DEL-01",
    attachments:{
      "ATTACH-DELETE":{id:"ATTACH-DELETE",fileName:"wrong-scan.pdf",mimeType:"application/pdf",size:250},
      "ATTACH-KEEP":{id:"ATTACH-KEEP",fileName:"correct-scan.pdf",mimeType:"application/pdf",size:300}
    }
  });
  write("reviewQueue/"+documentId,{id:documentId,status:"pending_review",type:"invoice"});
  const result=await invoke("POST","",{action:"deleteAttachment",documentId,attachmentId:"ATTACH-DELETE"});
  assert.equal(result.success,true);
  assert.equal(read("documents/"+documentId+"/attachments/ATTACH-DELETE"),null,"only the selected attachment metadata is removed");
  assert.equal(read("documents/"+documentId+"/attachments/ATTACH-KEEP").fileName,"correct-scan.pdf","other attachments remain linked");
  assert.equal(read("documents/"+documentId+"/number"),"INV-ATT-DEL-01","invoice details are not changed");
  assert.equal(read("documents/"+documentId+"/status"),"pending_review","the review status is not changed");
  assert.ok(read("reviewQueue/"+documentId),"the invoice remains in the review queue");

  await assert.rejects(invoke("POST","",{action:"deleteAttachment",documentId,attachmentId:"ATTACH-KEEP"},{
    profile:{uid:"TEST-REVIEWER",role:"user",status:"active",fullName:"Test Reviewer"},
    claims:{sub:"TEST-REVIEWER"},
    hasPermission:()=>false,
    requirePermission:(_profile,moduleId,action)=>{throw new Error("Permission denied: "+moduleId+"."+action);}
  }),/Permission denied/);
});


test("smart account review finding decisions persist and remain scoped to a month", async () => {
  write("journals/JRN-SMART-REVIEW-01",{
    id:"JRN-SMART-REVIEW-01",type:"journal",status:"posted",date:"2026-11-20",
    lines:[{accountCode:"2120",debit:0,credit:125,partyType:"vendor",partyId:"VENDOR-01"}]
  });
  const saved=await invoke("POST","",{
    action:"saveAccountReviewFindingDecision",findingId:"WITHHOLDING-TEST-01",
    period:"2026-11",journalId:"JRN-SMART-REVIEW-01",accountCode:"2120",
    status:"follow_up",notes:"التحقق من تطابق تحليل ضريبة الخصم مع المورد"
  });
  assert.equal(saved.success,true);
  assert.equal(saved.item.status,"follow_up");
  assert.equal(saved.item.journalId,"JRN-SMART-REVIEW-01");
  const fetched=await invoke("GET","?resource=accountReviewFindingDecisions");
  assert.equal(fetched.items["ARF_202611_WITHHOLDING-TEST-01"].notes,"التحقق من تطابق تحليل ضريبة الخصم مع المورد");
  await assert.rejects(
    invoke("POST","",{action:"saveAccountReviewFindingDecision",findingId:"INVALID-01",period:"2026-11",journalId:"MISSING-JOURNAL",status:"resolved"}),
    /غير موجود أو غير مرحّل/
  );
});


test("account 2150 is migrated as an analytical financing control and posted to its party ledger", async () => {
  await invoke("GET","?resource=bootstrap");
  const seeded=read("chartOfAccounts/2150");
  assert.ok(seeded,"account 2150 is available after finance bootstrap");

  // Simulate a legacy 2150 master with no analytical setup. The migration must
  // change only the control/subledger metadata, not its identity or balance nature.
  write("chartOfAccounts/2150",{
    ...seeded,
    name:"تمويل وقروض — سجل قديم",
    type:"liability",
    nature:"credit",
    parentCode:"21",
    isGroup:false,
    isControl:false,
    subledgerType:""
  });
  const legacyMissingParty=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-24",
    description:"Legacy financing account without lender",
    lines:[
      {accountCode:"2150",description:"Legacy financing",debit:0,credit:250},
      {accountCode:"1110",description:"Cash received",debit:250,credit:0}
    ]
  });
  assert.equal(legacyMissingParty.status,"needs_correction");
  assert.ok(legacyMissingParty.errors.some(error=>error.includes("جهة التمويل أو الدائن")),"2150 must require an analytic party even before account metadata migration");
  write("parties/VENDOR-2150-TEST",{code:"VENDOR-2150-TEST",name:"Supplier Must Not Be a Financier",partyType:"vendor",active:true});
  const wrongSupplier=await invoke("POST","",{action:"submitJournal",date:"2026-11-24",description:"Wrong supplier used as lender",lines:[
    {accountCode:"2150",description:"تمويل من مورد",debit:0,credit:50,partyId:"VENDOR-2150-TEST"},
    {accountCode:"1110",description:"Cash received",debit:50,credit:0}
  ]});
  assert.equal(wrongSupplier.status,"needs_correction");
  assert.ok(wrongSupplier.errors.some(error=>error.includes("مسجل كمورد وليس جهة تمويل")));
  write("financingParties/LEGACY-LENDER-2150",{code:"LEGACY-LENDER-2150",name:"Legacy Lender Registered",active:true});
  const legacyWithParty=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-24",
    description:"Legacy financing account with lender",
    lines:[
      {accountCode:"2150",description:"Legacy financing",debit:0,credit:250,partyId:"LEGACY-LENDER-2150"},
      {accountCode:"1110",description:"Cash received",debit:250,credit:0}
    ]
  });
  assert.equal(legacyWithParty.status,"pending_review");
  assert.equal(read("documents/"+legacyWithParty.id).lines[0].partyType,"financingParty","legacy 2150 journal lines must be normalized into the financing party ledger before migration");
  await invoke("GET","?resource=bootstrap");
  const migrated=read("chartOfAccounts/2150");
  assert.equal(migrated.subledgerType,"financingParty");
  assert.equal(migrated.isControl,true);
  assert.equal(migrated.isGroup,false);
  assert.equal(migrated.name,"تمويل وقروض — سجل قديم","existing account name must be preserved");
  assert.equal(migrated.type,"liability","existing liability classification must be preserved");
  assert.equal(migrated.nature,"credit","existing credit nature must be preserved");
  assert.equal(migrated.parentCode,"21");

  const missingParty=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-24",
    description:"Financing control without lender",
    lines:[
      {accountCode:"2150",description:"Financing received",debit:0,credit:250,partyType:"financingParty"},
      {accountCode:"1110",description:"Cash received",debit:250,credit:0}
    ]
  });
  assert.equal(missingParty.status,"needs_correction");
  assert.ok(missingParty.errors.some(error=>error.includes("جهة التمويل أو الدائن")));

  const lenderId="LENDER-2150-TEST";
  write("financingParties/"+lenderId,{code:lenderId,name:"Registered Lender 2150",active:true});
  const journal=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-24",
    description:"Financing received from lender",
    reference:"FIN-2150-TEST",
    lines:[
      {accountCode:"2150",description:"تمويل من جهة ممولة",debit:0,credit:250,partyId:lenderId},
      {accountCode:"1110",description:"استلام التمويل بالخزينة",debit:250,credit:0}
    ]
  });
  assert.equal(journal.status,"pending_review");
  const posted=await invoke("POST","",{action:"review",id:journal.id,decision:"approve",reason:"2150 analytical posting test"});
  assert.equal(posted.status,"posted");
  const indexed=read("partyLedger/financingParty/"+lenderId+"/2026-11/"+journal.id+"_1");
  assert.equal(indexed.credit,250);
  assert.equal(indexed.partyType,"financingParty");

  const partyView=await invoke("GET","?resource=party&type=financingParty&id="+encodeURIComponent(lenderId));
  const rows=Object.values(partyView.entries["2026-11"]||{});
  assert.ok(rows.some(row=>row.journalId===journal.id&&row.credit===250));
});


test("account 2150 is migrated as an analytical financing control and posted to its party ledger", async () => {
  await invoke("GET","?resource=bootstrap");
  const seeded=read("chartOfAccounts/2150");
  assert.ok(seeded,"account 2150 is available after finance bootstrap");

  // Simulate a legacy 2150 master with no analytical setup. The migration must
  // change only the control/subledger metadata, not its identity or balance nature.
  write("chartOfAccounts/2150",{
    ...seeded,
    name:"تمويل وقروض — سجل قديم",
    type:"liability",
    nature:"credit",
    parentCode:"21",
    isGroup:true,
    isControl:false,
    subledgerType:""
  });
  await invoke("GET","?resource=bootstrap");
  const migrated=read("chartOfAccounts/2150");
  assert.equal(migrated.subledgerType,"financingParty");
  assert.equal(migrated.isControl,true);
  assert.equal(migrated.isGroup,false);
  assert.equal(migrated.name,"تمويل وقروض — سجل قديم","existing account name must be preserved");
  assert.equal(migrated.type,"liability","existing liability classification must be preserved");
  assert.equal(migrated.nature,"credit","existing credit nature must be preserved");
  assert.equal(migrated.parentCode,"21");

  const missingParty=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-24",
    description:"Financing control without lender",
    lines:[
      {accountCode:"2150",description:"Financing received",debit:0,credit:250,partyType:"financingParty"},
      {accountCode:"1110",description:"Cash received",debit:250,credit:0}
    ]
  });
  assert.equal(missingParty.status,"needs_correction");
  assert.ok(missingParty.errors.some(error=>error.includes("جهة التمويل أو الدائن")));

  const lenderId="LENDER-2150-TEST";
  write("financingParties/"+lenderId,{code:lenderId,name:"Registered Lender 2150",active:true});
  const journal=await invoke("POST","",{
    action:"submitJournal",
    date:"2026-11-24",
    description:"Financing received from lender",
    reference:"FIN-2150-TEST",
    lines:[
      {accountCode:"2150",description:"تمويل من جهة ممولة",debit:0,credit:250,partyId:lenderId},
      {accountCode:"1110",description:"استلام التمويل بالخزينة",debit:250,credit:0}
    ]
  });
  assert.equal(journal.status,"pending_review");
  const posted=await invoke("POST","",{action:"review",id:journal.id,decision:"approve",reason:"2150 analytical posting test"});
  assert.equal(posted.status,"posted");
  const indexed=read("partyLedger/financingParty/"+lenderId+"/2026-11/"+journal.id+"_1");
  assert.equal(indexed.credit,250);
  assert.equal(indexed.partyType,"financingParty");

  const partyView=await invoke("GET","?resource=party&type=financingParty&id="+encodeURIComponent(lenderId));
  const rows=Object.values(partyView.entries["2026-11"]||{});
  assert.ok(rows.some(row=>row.journalId===journal.id&&row.credit===250));
});


test("legacy imported journals can be deleted from archive with an audit snapshot and no leftover review row", async () => {
  await invoke("GET","?resource=bootstrap");
  const journalId="LEGACY-ARCHIVE-DELETE-API-01";
  const journal={
    id:journalId,type:"journal",sourceType:"legacyImport",sourceJournalNumber:"ARCH-DELETE-01",
    date:"2026-11-22",number:"ARCH-DELETE-01",description:"Imported journal to remove",
    reference:"ARCH-DELETE-01",currency:"EGP",status:"needs_correction",
    errors:["Missing analytic party"],warnings:["Source warning"],
    lines:[
      {accountCode:"6100",debit:100,credit:0,description:"Expense",sourceLineNo:1},
      {accountCode:"1110",debit:0,credit:100,description:"Cash",sourceLineNo:2}
    ]
  };
  write("documents/"+journalId,journal);
  write("reviewQueue/"+journalId,{id:journalId,type:"journal",status:"needs_correction"});
  const result=await invoke("POST","",{action:"deleteJournal",id:journalId,reason:"حذف قيد مستورد بالخطأ"});
  assert.equal(result.deleted,true);
  assert.deepEqual(result.deletedIds,[journalId]);
  assert.equal(read("documents/"+journalId),null,"the imported journal is removed from the archive list");
  assert.equal(read("reviewQueue/"+journalId),null,"the journal cannot remain in the review queue");
  assert.equal(read("journals/"+journalId),null,"no posted journal index is created or left behind");
  assert.ok(Object.values(read("audit")||{}).some(item=>
    item&&item.action==="delete_linked_journal_chain"&&item.documentId===journalId&&
    item.snapshot&&item.snapshot.sourceType==="legacyImport"
  ),"the full imported journal snapshot remains available in the audit log");
});


test("refundable deposits with third parties use a dedicated analytic subledger and party ledger", async () => {
  await invoke("GET","?resource=bootstrap");
  const accountCode="1459";
  write("chartOfAccounts/"+accountCode,{
    code:accountCode,name:"تأمينات مسترده لدي الغير",type:"asset",nature:"debit",
    parentCode:"11",isGroup:false,isControl:false,active:true,subledgerType:""
  });

  const legacyMissingParty=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-24",description:"Legacy deposit account without migrated metadata",
    lines:[
      {accountCode,description:"Refundable deposit paid",debit:75,credit:0},
      {accountCode:"1110",description:"Cash paid",debit:0,credit:75}
    ]
  });
  assert.equal(legacyMissingParty.status,"needs_correction");
  assert.ok(legacyMissingParty.errors.some(error=>error.includes("جهة التأمينات المستردة")));

  // Bootstrap detects the existing leaf control account by its Arabic name.
  await invoke("GET","?resource=bootstrap");
  const account=read("chartOfAccounts/"+accountCode);
  assert.equal(account.subledgerType,"securityDepositParty");
  assert.equal(account.isControl,true);
  assert.equal(account.type,"asset");
  assert.equal(account.nature,"debit");
  assert.equal(account.parentCode,"11");

  const missingParty=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-24",description:"Refundable deposit without analytic party",
    lines:[
      {accountCode,description:"Refundable deposit paid",debit:75,credit:0},
      {accountCode:"1110",description:"Cash paid",debit:0,credit:75}
    ]
  });
  assert.equal(missingParty.status,"needs_correction");
  assert.ok(missingParty.errors.some(error=>error.includes("جهة التأمينات المستردة")));

  const added=await invoke("POST","",{
    action:"saveMaster",kind:"securityDepositParties",
    item:{code:"DEP-UTIL-01",name:"شركة خدمات المرافق",reference:"CONTRACT-DEP-01",active:true}
  });
  assert.equal(added.success,true);
  assert.equal(read("securityDepositParties/DEP-UTIL-01").name,"شركة خدمات المرافق");

  const unknownParty=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-24",description:"Unregistered refundable deposit party",
    lines:[
      {accountCode,description:"Deposit paid",debit:25,credit:0,partyId:"DEP-UNKNOWN"},
      {accountCode:"1110",description:"Cash paid",debit:0,credit:25}
    ]
  });
  assert.equal(unknownParty.status,"needs_correction");
  assert.ok(unknownParty.errors.some(error=>error.includes("غير مسجلة أو موقوفة")));

  const journal=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-24",description:"Refundable deposit paid to utility provider",
    reference:"DEP-REF-01",
    lines:[
      {accountCode,description:"تأمين مسترد لدى شركة خدمات المرافق",debit:75,credit:0,partyId:"DEP-UTIL-01"},
      {accountCode:"1110",description:"سداد التأمين من الخزينة",debit:0,credit:75}
    ]
  });
  assert.equal(journal.status,"pending_review");
  assert.equal(read("documents/"+journal.id+"/lines/0/partyType"),"securityDepositParty","the account name must infer the refundable-deposit analytic type");
  const approved=await invoke("POST","",{
    action:"review",id:journal.id,decision:"approve",reason:"اختبار تحليل التأمينات المستردة"
  });
  assert.equal(approved.status,"posted");

  const indexed=read("partyLedger/securityDepositParty/DEP-UTIL-01/2026-11/"+journal.id+"_1");
  assert.equal(indexed.debit,75);
  assert.equal(indexed.partyType,"securityDepositParty");
  const partyView=await invoke("GET","?resource=party&type=securityDepositParty&id=DEP-UTIL-01");
  const entries=Object.values(partyView.entries["2026-11"]||{});
  assert.ok(entries.some(entry=>entry.journalId===journal.id&&entry.debit===75));

  const deleted=await invoke("POST","",{
    action:"deleteMaster",kind:"securityDepositParties",code:"DEP-UTIL-01"
  });
  assert.equal(deleted.deleted,false);
  assert.equal(deleted.deactivated,true);
  assert.equal(read("securityDepositParties/DEP-UTIL-01").active,false);
  assert.ok(deleted.references.some(reference=>reference.includes("الأستاذ المساعد للتأمينات المستردة")));
});


test("small-balance settings validate thresholds and dedicated offset accounts", async () => {
  database.chartOfAccounts = {
    "7901": {code:"7901",name:"مصروفات التسويات",type:"expense",isGroup:false,active:true},
    "7902": {code:"7902",name:"فروق تقريب مدينة",type:"expense",isGroup:false,active:true},
    "4301": {code:"4301",name:"مكاسب التسويات",type:"revenue",isGroup:false,active:true},
    "4302": {code:"4302",name:"فروق تقريب دائنة",type:"revenue",isGroup:false,active:true},
    "1110": {code:"1110",name:"الخزينة",type:"asset",isGroup:false,active:true,isControl:true}
  };
  const result = await invoke("POST","",{
    action:"saveAccountReviewSettings",roundingThreshold:1,partyThreshold:10,
    roundingDebitAccountCode:"7902",roundingCreditAccountCode:"4302",
    supplierDebitOffsetAccount:"7901",supplierCreditOffsetAccount:"4301",
    customerDebitOffsetAccount:"7901",customerCreditOffsetAccount:"4301"
  });
  assert.equal(result.success,true);
  assert.equal(result.item.roundingThreshold,1);
  assert.equal(result.item.partyThreshold,10);
  assert.equal(read("settings/accountReviewSmallBalances/roundingDebitAccountCode"),"7902");
  database.chartOfAccounts["7902"].type="asset";
  const configured=await invoke("GET","?resource=accountReviewSettings");
  assert.equal(configured.item.roundingDebitAccountCode,"","an offset code already used by another account type must not be suggested");
  database.chartOfAccounts["7902"].type="expense";
  await assert.rejects(invoke("POST","",{action:"saveAccountReviewSettings",roundingDebitAccountCode:"1110"}),/ليس حسابًا تفصيليًا نشطًا وغير رقابي/);
});


test("analytic party ledger matches the selected customer or supplier code against canonical source-document party IDs", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/281",{code:"281",name:"الموردون",type:"liability",nature:"credit",isControl:true,subledgerType:"vendor"});
  write("chartOfAccounts/1210",{code:"1210",name:"العملاء",type:"asset",nature:"debit",isControl:true,subledgerType:"customer"});
  write("parties/VENDOR-STATEMENT-01",{code:"VENDOR-STATEMENT-01",name:"Supplier statement test",partyType:"vendor"});
  write("parties/CUSTOMER-STATEMENT-01",{code:"CUSTOMER-STATEMENT-01",name:"Customer statement test",partyType:"customer"});
  write("documents/INV-VENDOR-STATEMENT-01",{id:"INV-VENDOR-STATEMENT-01",type:"invoice",invoiceType:"purchase",partyId:"VENDOR-STATEMENT-01"});
  write("documents/INV-CUSTOMER-STATEMENT-01",{id:"INV-CUSTOMER-STATEMENT-01",type:"invoice",invoiceType:"sales",partyId:"CUSTOMER-STATEMENT-01"});
  write("journals/JRN-VENDOR-STATEMENT-01",{id:"JRN-VENDOR-STATEMENT-01",date:"2026-11-10",status:"posted",sourceType:"invoice",sourceId:"INV-VENDOR-STATEMENT-01",lines:[{accountCode:"281",debit:0,credit:125,partyId:"OLD-VENDOR-ID"}]});
  write("journals/JRN-CUSTOMER-STATEMENT-01",{id:"JRN-CUSTOMER-STATEMENT-01",date:"2026-11-11",status:"posted",sourceType:"invoice",sourceId:"INV-CUSTOMER-STATEMENT-01",lines:[{accountCode:"1210",debit:250,credit:0,partyId:"OLD-CUSTOMER-ID"}]});
  const vendor=await invoke("GET","?resource=party&type=vendor&id=VENDOR-STATEMENT-01");
  const customer=await invoke("GET","?resource=party&type=customer&id=CUSTOMER-STATEMENT-01");
  const vendorRows=Object.values(vendor.entries||{}).flatMap(monthRows=>Object.values(monthRows||{}));
  const customerRows=Object.values(customer.entries||{}).flatMap(monthRows=>Object.values(monthRows||{}));
  assert.ok(vendorRows.some(row=>row.journalId==="JRN-VENDOR-STATEMENT-01"&&row.credit===125));
  assert.ok(customerRows.some(row=>row.journalId==="JRN-CUSTOMER-STATEMENT-01"&&row.debit===250));
});


test("unposting and reapproving a partner current-account transfer uses an atomic root multi-location update", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/TEST-PARTNER-EXP",{code:"TEST-PARTNER-EXP",name:"Partner transfer test expense",type:"expense",nature:"debit",active:true,isGroup:false});
  write("chartOfAccounts/TEST-PARTNER-CASH",{code:"TEST-PARTNER-CASH",name:"Partner transfer test cash",type:"asset",nature:"debit",active:true,isGroup:false});
  const ownerUid="PARTNERUNPOSTOWNER",transactionId="PARTNERUNPOSTTXN",transferId="PARTNERUNPOSTTRF";
  const journalId="PARTNER-UNPOST-REAPPROVE-01",sourceId=ownerUid+"--"+transactionId+"--"+transferId;
  const lines=[
    {accountCode:"TEST-PARTNER-EXP",debit:125,credit:0,description:"Partner transfer expense"},
    {accountCode:"TEST-PARTNER-CASH",debit:0,credit:125,description:"Partner transfer cash"}
  ];
  const journal={id:journalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"partnerCurrentAccountTransfer",
    sourceId,transferDirection:"toCurrent",transferTreatment:"custodyReclassification",description:"Partner current transfer reapproval test",currency:"EGP",lines};
  write("journals/"+journalId,journal);
  write("documents/"+journalId,journal);
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{
    id:transactionId,ownerUid,bookScope:"personal",type:"expense",amount:125,date:"2026-11-18",status:"approved",
    partnerCurrentAccountTransfer:{active:true,pending:false,transferId,lastJournalId:journalId}
  });
  write("periods/2026-11/entries/"+journalId,{id:journalId,status:"posted",date:journal.date});
  write("ledger/TEST-PARTNER-EXP/2026-11/"+journalId+"_1",{accountCode:"TEST-PARTNER-EXP",debit:125,credit:0});
  write("ledger/TEST-PARTNER-CASH/2026-11/"+journalId+"_2",{accountCode:"TEST-PARTNER-CASH",debit:0,credit:125});

  const unposted=await invoke("POST","",{action:"unpostJournal",id:journalId,reason:"Return partner transfer to review"});
  assert.equal(unposted.unposted,true);
  assert.equal(read("documents/"+journalId+"/status"),"pending_review");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/pending"),true);
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/pendingJournalId"),journalId);

  const rootPatchCount=adminPatchRootCalls.length;
  const childPatchCount=adminPatchRootAtCalls.length;
  const approved=await invoke("POST","",{action:"review",id:journalId,decision:"approve",reason:"Reapprove after unposting"});
  assert.equal(approved.status,"posted");
  assert.equal(adminPatchRootCalls.length,rootPatchCount+1,"approval and source movement must be persisted in one root multi-location PATCH");
  assert.equal(adminPatchRootAtCalls.length,childPatchCount,"approval must not send slash-delimited keys to a child PATCH body");
  const committed=adminPatchRootCalls[adminPatchRootCalls.length-1];
  assert.ok(committed["financial/journals/"+journalId],"the posted journal must be in the same root transaction as the source movement");
  assert.ok(committed["financial/ledger/TEST-PARTNER-EXP/2026-11/"+journalId+"_1"],"the journal ledger rows must be in the same root transaction as the source movement");
  assert.equal(committed["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/active"],true);
  assert.equal(committed["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/pending"],false);
  assert.equal(read("journals/"+journalId+"/status"),"posted");
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/lastReviewStatus"),"posted");
});


test("unposting a partner current-account journal atomically removes its ledger impact and returns its source to review", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/TEST-PARTNER-EXP",{code:"TEST-PARTNER-EXP",name:"Partner transfer test expense",type:"expense",nature:"debit",active:true,isGroup:false});
  write("chartOfAccounts/TEST-PARTNER-CASH",{code:"TEST-PARTNER-CASH",name:"Partner transfer test cash",type:"asset",nature:"debit",active:true,isGroup:false});
  const ownerUid="PARTNER-ATOMIC-OWNER",transactionId="PARTNER-ATOMIC-TXN",transferId="PARTNER-ATOMIC-TRANSFER";
  const journalId="PARTNER-ATOMIC-UNPOST",sourceId=ownerUid+"--"+transactionId+"--"+transferId;
  const journal={id:journalId,type:"journal",status:"posted",date:"2026-11-18",sourceType:"partnerCurrentAccountTransfer",sourceId,
    transferDirection:"toCurrent",description:"Partner current test",lines:[
      {accountCode:"TEST-PARTNER-EXP",partyType:"partnerCurrentAccount",partyId:ownerUid,debit:125,credit:0,description:"Expense"},
      {accountCode:"TEST-PARTNER-CASH",debit:0,credit:125,description:"Cash"}
    ]};
  write("journals/"+journalId,journal);
  write("documents/"+journalId,journal);
  write("cashCustodies/"+ownerUid+"/transactions/"+transactionId,{id:transactionId,bookScope:"personal",type:"expense",amount:125,status:"approved",
    partnerCurrentAccountTransfer:{active:true,pending:false,pendingJournalId:null,pendingTransferId:null,pendingDirection:null,lastJournalId:journalId}});
  write("ledger/TEST-PARTNER-EXP/2026-11/"+journalId+"_1",{journalId,accountCode:"TEST-PARTNER-EXP",debit:125,credit:0});
  write("partyLedger/partnerCurrentAccount/"+ownerUid+"/2026-11/"+journalId+"_1",{journalId,lineNo:1,accountCode:"TEST-PARTNER-EXP",debit:125,credit:0});
  write("ledger/TEST-PARTNER-CASH/2026-11/"+journalId+"_2",{journalId,accountCode:"TEST-PARTNER-CASH",debit:0,credit:125});
  write("periods/2026-11/entries/"+journalId,journal);

  const rootCount=adminPatchRootCalls.length,childCount=adminPatchRootAtCalls.length;
  const result=await invoke("POST","",{action:"unpostJournal",id:journalId,reason:"Return to review from the partner statement"});
  assert.equal(result.unposted,true);
  assert.equal(adminPatchRootCalls.length,rootCount+1,"financial changes and the source marker must share one root PATCH");
  assert.equal(adminPatchRootAtCalls.length,childCount,"no invalid child PATCH with slash-delimited keys is allowed");
  const patch=adminPatchRootCalls[adminPatchRootCalls.length-1];
  assert.equal(patch["financial/journals/"+journalId],null);
  assert.equal(patch["financial/ledger/TEST-PARTNER-EXP/2026-11/"+journalId+"_1"],null);
  assert.equal(patch["financial/partyLedger/partnerCurrentAccount/"+ownerUid+"/2026-11/"+journalId+"_1"],null);
  assert.equal(patch["cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/pending"],true);
  assert.equal(read("documents/"+journalId+"/status"),"pending_review");
  assert.equal(read("journals/"+journalId),null);
  assert.equal(read("ledger/TEST-PARTNER-EXP/2026-11/"+journalId+"_1"),null);
  assert.equal(read("partyLedger/partnerCurrentAccount/"+ownerUid+"/2026-11/"+journalId+"_1"),null);
  assert.equal(read("cashCustodies/"+ownerUid+"/transactions/"+transactionId+"/partnerCurrentAccountTransfer/pending"),true);
});


test("bank statement uploads are saved as visible drafts before review and have no ledger impact until approval", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/1120",{code:"1120",name:"Draft Bank",type:"asset",nature:"debit",active:true,isGroup:false,isControl:true});
  write("chartOfAccounts/6100",{code:"6100",name:"Draft Bank Expense",type:"expense",nature:"debit",active:true,isGroup:false});
  const staged=await invoke("POST","",{
    action:"prepareBankImport",id:"BANK-DRAFT-PREVIEW-TEST-01",bankAccountCode:"1120",
    fileNames:["draft-bank-nov.xlsx"],
    rows:[{date:"2026-11-27",amount:325.5,direction:"out",description:"Draft bank supplier fee",reference:"DRAFT-BANK-01",currency:"EGP",sourceFileName:"draft-bank-nov.xlsx",sourceRowNumber:9}]
  });
  assert.equal(staged.status,"draft");
  assert.equal(staged.rows,1);
  const draft=Object.values(read("documents")||{}).find(item=>item&&item.importId===staged.importId&&item.type==="bankLine");
  assert.ok(draft);
  assert.equal(draft.status,"draft");
  assert.equal(read("reviewQueue/"+draft.id),null,"a saved draft must not be submitted to the review queue yet");
  assert.equal(read("journals/"+draft.id),null,"a saved draft must not create a posted journal");
  assert.equal(read("ledger/1120/2026-11/"+draft.id+"_2"),null,"a saved draft must not affect the bank ledger");
  assert.equal(read("bankImports/"+staged.importId+"/status"),"draft");
  const listed=await invoke("GET","?resource=bankImports");
  assert.ok(listed.items[staged.importId],"bankImports is accepted as a resource alias");
  assert.ok(listed.lines.some(line=>line.id===draft.id&&line.status==="draft"),"the bank screen can read saved draft movements");
  await invoke("POST","",{
    action:"setBankOffset",id:draft.id,offsetAccountCode:"6100",rememberRule:false
  });
  assert.equal(read("documents/"+draft.id+"/offsetAccountCode"),"6100");
  assert.equal(read("reviewQueue/"+draft.id),null,"editing a draft must not create a review-queue row");
  const sent=await invoke("POST","",{action:"sendBankImportForReview",importId:staged.importId});
  assert.equal(sent.status,"submitted_for_review");
  assert.equal(sent.rows,1);
  assert.equal(read("documents/"+draft.id+"/status"),"pending_review");
  assert.equal(read("reviewQueue/"+draft.id).status,"pending_review");
  assert.equal(read("journals/"+draft.id),null,"submission to review is not approval or posting");
  assert.equal(read("ledger/1120/2026-11/"+draft.id+"_2"),null,"sending for review must leave the bank balance unchanged");
  const approved=await invoke("POST","",{action:"review",id:draft.id,decision:"approve",reason:"Approve isolated draft bank import test"});
  assert.equal(approved.status,"posted");
  const journal=read("journals/"+approved.journalId);
  assert.ok(journal.lines.some(line=>line.accountCode==="6100"&&line.debit===325.5));
  assert.ok(journal.lines.some(line=>line.accountCode==="1120"&&line.credit===325.5));
  assert.equal(journal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0),journal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0));
  assert.equal(read("documents/"+draft.id+"/status"),"posted");
});

test("unknown financial resources report the requested resource name", async () => {
  await assert.rejects(invoke("GET","?resource=unknownBankResource"),/Unknown financial data resource: unknownBankResource/);
});


test("bank statement imports retain source columns, detect duplicates across selected files, and reuse analytic coding rules", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/1120",{code:"1120",name:"Main Test Bank",type:"asset",nature:"debit",active:true,isGroup:false,isControl:true});
  write("chartOfAccounts/1210",{code:"1210",name:"Customers",type:"asset",nature:"debit",active:true,isGroup:false,isControl:true,subledgerType:"customer"});
  const first=await invoke("POST","",{
    action:"submitBankImport",bankAccountCode:"1120",bankAccountNumber:"2020147551101014",
    fileNames:["bank-nov-16.xls","bank-nov-29.xls"],
    rows:[
      {date:"2026-11-27",valueDate:"2026-11-27",amount:1500,direction:"in",description:"Recurring customer collection - first transfer",reference:"ACH-RULE-001",bankBalance:84500,currency:"EGP",bankAccountNumber:"2020147551101014",sourceFileName:"bank-nov-16.xls",sourceRowNumber:14},
      {date:"2026-11-27",valueDate:"2026-11-27",amount:1500,direction:"in",description:"Recurring customer collection - first transfer",reference:"ACH-RULE-001",bankBalance:84500,currency:"EGP",bankAccountNumber:"2020147551101014",sourceFileName:"bank-nov-29.xls",sourceRowNumber:18}
    ]
  });
  assert.equal(first.rows,2);
  assert.equal(first.duplicates,1,"same movement found in another selected file must be flagged as a duplicate");
  const firstDocs=Object.values(read("documents")||{}).filter(doc=>doc&&doc.importId===first.importId&&doc.type==="bankLine");
  assert.equal(firstDocs.length,2);
  const original=firstDocs.find(doc=>doc.status==="pending_review");
  const duplicate=firstDocs.find(doc=>doc.status==="duplicate_review");
  assert.ok(original&&duplicate);
  assert.equal(original.valueDate,"2026-11-27");
  assert.equal(original.bankBalance,84500);
  assert.equal(original.bankAccountNumber,"2020147551101014");
  assert.equal(original.sourceFileName,"bank-nov-16.xls");
  await invoke("POST","",{
    action:"setBankOffset",id:original.id,offsetAccountCode:"1210",
    partyType:"customer",partyId:"BANK-CLIENT-001",partyName:"Bank Client",
    rulePattern:"Recurring customer collection",rememberRule:true
  });
  assert.equal(read("documents/"+original.id).partyId,"BANK-CLIENT-001");
  const second=await invoke("POST","",{
    action:"submitBankImport",bankAccountCode:"1120",bankAccountNumber:"2020147551101014",
    fileNames:["bank-december.xls"],
    rows:[{date:"2026-11-28",valueDate:"2026-11-28",amount:725,direction:"in",description:"Recurring customer collection - second transfer",reference:"ACH-RULE-002",bankBalance:85225,sourceFileName:"bank-december.xls"}]
  });
  assert.equal(second.rows,1);
  const suggested=Object.values(read("documents")||{}).find(doc=>doc&&doc.importId===second.importId&&doc.type==="bankLine");
  assert.ok(suggested);
  assert.equal(suggested.offsetAccountCode,"1210");
  assert.equal(suggested.partyType,"customer");
  assert.equal(suggested.partyId,"BANK-CLIENT-001");
  assert.equal(suggested.codingSource,"learned_rule");
  const approved=await invoke("POST","",{action:"review",id:suggested.id,decision:"approve",reason:"Bank statement coding review test"});
  const journal=read("journals/"+approved.journalId);
  assert.ok(journal.lines.some(line=>line.accountCode==="1120"&&line.debit===725));
  assert.ok(journal.lines.some(line=>line.accountCode==="1210"&&line.credit===725&&line.partyType==="customer"&&line.partyId==="BANK-CLIENT-001"));
  assert.equal(read("documents/"+suggested.id).status,"posted");
  assert.equal(read("reviewQueue/"+suggested.id),null);
});


test("invoice accounting proposal edits persist and flow into approved purchase and sales journals", async () => {
  await invoke("GET","?resource=bootstrap");
  await invoke("POST","",{action:"saveMaster",kind:"costCenters",item:{code:"CC-INV-PROP",name:"Invoice Proposal Cost Center",active:true}});
  write("chartOfAccounts/6501",{code:"6501",name:"Maintenance Expense Override",type:"expense",nature:"debit",active:true,isGroup:false});
  write("chartOfAccounts/4201",{code:"4201",name:"Service Revenue Override",type:"revenue",nature:"credit",active:true,isGroup:false});
  write("chartOfAccounts/1499",{code:"1499",name:"فواتير بدون ضريبة - حساب بديل",type:"asset",nature:"debit",active:true,isGroup:false});
  write("chartOfAccounts/2199",{code:"2199",name:"مخرجات ضريبة - حساب بديل",type:"liability",nature:"credit",active:true,isGroup:false});
  write("vendors/VENDOR-PROPOSAL-01",{code:"VENDOR-PROPOSAL-01",name:"Proposal Supplier",partyType:"vendor"});
  write("clients/CUSTOMER-PROPOSAL-01",{code:"CUSTOMER-PROPOSAL-01",name:"Proposal Customer",partyType:"customer"});

  const purchase=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-PROPOSAL-EDIT-01",
    partyId:"VENDOR-PROPOSAL-01",partyName:"Proposal Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"OCR-WRONG-CODE",quantity:1,unitPrice:100}],
    journalLineOverrides:{
      "invoiceLine:0":{accountCode:"6501",description:"Edited maintenance expense",costCenterId:"CC-INV-PROP"},
      primaryVat:{accountCode:"1499",description:"Edited input VAT description",costCenterId:"CC-INV-PROP"},
      party:{accountCode:"281",description:"Edited supplier control line",costCenterId:"CC-INV-PROP"}
    }
  });
  assert.equal(purchase.status,"pending_review");
  assert.equal(read("documents/"+purchase.id).journalLineOverrides["invoiceLine:0"].accountCode,"6501");
  const purchaseApproved=await invoke("POST","",{action:"review",id:purchase.id,decision:"approve",reason:"Approve edited purchase proposal"});
  assert.equal(purchaseApproved.status,"posted");
  const purchaseJournal=read("journals/"+purchaseApproved.journalId);
  const expense=purchaseJournal.lines.find(line=>line.description==="Edited maintenance expense");
  const inputVat=purchaseJournal.lines.find(line=>line.description==="Edited input VAT description");
  const supplier=purchaseJournal.lines.find(line=>line.description==="Edited supplier control line");
  assert.ok(expense);
  assert.equal(expense.accountCode,"6501");
  assert.equal(expense.debit,100);
  assert.equal(expense.costCenterId,"CC-INV-PROP");
  assert.ok(inputVat);
  assert.equal(inputVat.accountCode,"1499","the reviewer-selected VAT posting account must be accepted");
  assert.equal(inputVat.taxCode,"VAT-IN-14","the selected posting account must not silently change the invoice tax classification");
  assert.equal(inputVat.costCenterId,"CC-INV-PROP");
  assert.ok(supplier);
  assert.equal(supplier.accountCode,"281");
  assert.equal(supplier.credit,114);
  assert.equal(supplier.partyType,"vendor");
  assert.equal(supplier.costCenterId,"CC-INV-PROP");
  assert.equal(purchaseJournal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0),114);
  assert.equal(purchaseJournal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0),114);

  const sales=await invoke("POST","",{
    action:"submitInvoice",type:"sales",date:"2026-12-01",number:"SAL-PROPOSAL-EDIT-01",
    partyId:"CUSTOMER-PROPOSAL-01",partyName:"Proposal Customer",currency:"EGP",taxCode:"VAT-OUT-14",taxRate:14,
    lines:[{description:"Consulting service",kind:"service",incomeAccountCode:"4100",quantity:1,unitPrice:200}],
    journalLineOverrides:{
      "invoiceLine:0":{accountCode:"4201",description:"Edited service revenue",costCenterId:"CC-INV-PROP"},
      primaryVat:{accountCode:"2199",description:"Edited output VAT description"},
      party:{accountCode:"1210",description:"Edited customer control line",costCenterId:"CC-INV-PROP"}
    }
  });
  assert.equal(sales.status,"pending_review");
  const salesApproved=await invoke("POST","",{action:"review",id:sales.id,decision:"approve",reason:"Approve edited sales proposal"});
  assert.equal(salesApproved.status,"posted");
  const salesJournal=read("journals/"+salesApproved.journalId);
  const revenue=salesJournal.lines.find(line=>line.description==="Edited service revenue");
  const outputVat=salesJournal.lines.find(line=>line.description==="Edited output VAT description");
  const customer=salesJournal.lines.find(line=>line.description==="Edited customer control line");
  assert.ok(revenue);
  assert.equal(revenue.accountCode,"4201");
  assert.equal(revenue.credit,200);
  assert.equal(revenue.costCenterId,"CC-INV-PROP");
  assert.ok(outputVat);
  assert.equal(outputVat.accountCode,"2199","the reviewer-selected output VAT posting account must be accepted");
  assert.equal(outputVat.taxCode,"VAT-OUT-14","the selected posting account must preserve the tax code");
  assert.ok(customer);
  assert.equal(customer.accountCode,"1210");
  assert.equal(customer.debit,228);
  assert.equal(customer.partyType,"customer");
  assert.equal(customer.costCenterId,"CC-INV-PROP");
  assert.equal(salesJournal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0),228);
  assert.equal(salesJournal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0),228);

  write("chartOfAccounts/6502",{code:"6502",name:"Buffet expense with supplier analysis",type:"expense",nature:"debit",active:true,isGroup:false,subledgerType:"vendor"});
  const analyticInvoice=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-PROPOSAL-ANALYTIC-01",
    partyId:"VENDOR-PROPOSAL-01",partyName:"Proposal Supplier",currency:"EGP",
    lines:[{description:"Buffet supplies",kind:"service",accountCode:"6100",quantity:1,unitPrice:50}]
  });
  assert.equal(analyticInvoice.status,"pending_review");
  const analyticUpdate=await invoke("POST","",{action:"updateReviewInvoice",id:analyticInvoice.id,
    invoice:{invoiceType:"purchase",date:"2026-12-01",number:"PUR-PROPOSAL-ANALYTIC-01",partyId:"VENDOR-PROPOSAL-01",partyName:"Proposal Supplier",currency:"EGP",taxRate:14,taxAmount:"",discount:0,
      journalLineOverrides:{"invoiceLine:0":{accountCode:"6502",description:"Buffet expense with vendor analysis",costCenterId:"CC-INV-PROP",partyType:"vendor",partyId:"VENDOR-PROPOSAL-01"}}},
    lines:read("documents/"+analyticInvoice.id).lines
  });
  assert.deepEqual(analyticUpdate.errors,[],"reviewer-selected subledger type and party must pass validation");
  const savedAnalyticOverride=read("documents/"+analyticInvoice.id+"/journalLineOverrides/invoiceLine:0");
  assert.equal(savedAnalyticOverride.partyType,"vendor","review API persists the selected analytical party type");
  assert.equal(savedAnalyticOverride.partyId,"VENDOR-PROPOSAL-01","review API persists the selected analytical party code");
  const analyticPosted=await invoke("POST","",{action:"review",id:analyticInvoice.id,decision:"approve",reason:"verify analytical fields update with account"});
  assert.equal(analyticPosted.status,"posted");
  const analyticJournal=read("journals/"+analyticPosted.journalId);
  const analyticExpense=analyticJournal.lines.find(line=>line.description==="Buffet expense with vendor analysis");
  assert.ok(analyticExpense);
  assert.equal(analyticExpense.accountCode,"6502");
  assert.equal(analyticExpense.partyType,"vendor");
  assert.equal(analyticExpense.partyId,"VENDOR-PROPOSAL-01");
  assert.equal(analyticExpense.costCenterId,"CC-INV-PROP");

  write("items/ITEM-BOUFFET-EXPENSE-01",{code:"ITEM-BOUFFET-EXPENSE-01",name:"Buffet supplies recognized by OCR",itemType:"stock",unit:"piece",active:true,warehouseCode:"default"});
  const buffetInvoice=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-BOUFFET-EXPENSE-01",
    partyId:"VENDOR-PROPOSAL-01",partyName:"Proposal Supplier",currency:"EGP",
    lines:[{description:"Buffet supplies",kind:"stock",itemCode:"ITEM-BOUFFET-EXPENSE-01",warehouseCode:"default",quantity:2,unitPrice:40}],
    journalLineOverrides:{"invoiceLine:0":{accountCode:"6501",description:"Buffet operating expense"}}
  });
  assert.equal(buffetInvoice.status,"pending_review");
  assert.deepEqual(buffetInvoice.errors,[],"a stock-recognized invoice line may be reclassified to an expense account");
  assert.equal(read("documents/"+buffetInvoice.id+"/lines/0/kind"),"service","expense account changes the item's accounting treatment");
  const buffetPosted=await invoke("POST","",{action:"review",id:buffetInvoice.id,decision:"approve",reason:"post buffet supplies as expense"});
  assert.equal(buffetPosted.status,"posted");
  const buffetJournal=read("journals/"+buffetPosted.journalId);
  assert.ok(buffetJournal.lines.some(line=>line.accountCode==="6501"&&line.debit===80&&line.description==="Buffet operating expense"));
  assert.equal(Object.values(read("inventory/movements")||{}).some(movement=>movement&&movement.invoiceId===buffetInvoice.id),false,"expense-classified buffet lines do not create stock receipts");
  assert.equal(read("inventory/balances/default/ITEM-BOUFFET-EXPENSE-01"),null,"expense-classified buffet lines do not increase inventory");
});

test("invoice accounting proposal accepts any active posting account and rejects invalid accounts", async () => {
  await invoke("GET","?resource=bootstrap");
  write("vendors/VENDOR-PROPOSAL-INVALID",{code:"VENDOR-PROPOSAL-INVALID",name:"Invalid Proposal Supplier",partyType:"vendor"});
  const submitted=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-PROPOSAL-ANY-ACCOUNT-01",
    partyId:"VENDOR-PROPOSAL-INVALID",partyName:"Invalid Proposal Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}],
    journalLineOverrides:{"invoiceLine:0":{accountCode:"1110"}}
  });
  assert.equal(submitted.status,"pending_review","any active postable account can be selected on an invoice journal line");
  assert.equal(read("documents/"+submitted.id).journalLineOverrides["invoiceLine:0"].accountCode,"1110");
  const invalid=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-PROPOSAL-INVALID-ACCOUNT-01",
    partyId:"VENDOR-PROPOSAL-INVALID",partyName:"Invalid Proposal Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,
    lines:[{description:"Maintenance service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}],
    journalLineOverrides:{"invoiceLine:0":{accountCode:"999999"}}
  });
  assert.ok((invalid.errors||[]).some(error=>error.includes("غير موجود أو غير قابل للترحيل.")));
});


test("invoice approval validates the actual warehouse and stale deleted-invoice fingerprints do not block retries", async () => {
  await invoke("GET","?resource=bootstrap");
  assert.equal(read("warehouses/default").active,true,"bootstrap always ensures the system default warehouse exists");
  await assert.rejects(
    invoke("POST","",{action:"deleteMaster",kind:"warehouses",code:"default"}),
    /لا يمكن حذف المخزن الافتراضي/
  );
  write("vendors/VENDOR-WAREHOUSE-FIX",{code:"VENDOR-WAREHOUSE-FIX",name:"Warehouse Fix Supplier",partyType:"vendor"});
  await invoke("POST","",{action:"saveMaster",kind:"items",item:{code:"ITEM-WAREHOUSE-FIX",name:"Warehouse Fix Stock",itemType:"stock",unit:"piece",warehouseCode:"default"}});
  await invoke("POST","",{action:"saveMaster",kind:"warehouses",item:{code:"WH-WAREHOUSE-FIX",name:"Warehouse Fix Main"}});
  const invoiceData={
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-WAREHOUSE-FIX-01",
    partyId:"VENDOR-WAREHOUSE-FIX",partyName:"Warehouse Fix Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,
    lines:[{description:"Warehouse validation stock",kind:"stock",itemCode:"ITEM-WAREHOUSE-FIX",quantity:2,unitPrice:100,warehouseCode:"WH-MISSING-FIX"}]
  };
  const submitted=await invoke("POST","",invoiceData);
  assert.equal(submitted.status,"pending_review");
  assert.ok(submitted.errors.some(error=>error.includes("WH-MISSING-FIX")),"a missing warehouse is made visible before approval");
  await assert.rejects(
    invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"warehouse must be selected"}),
    /WH-MISSING-FIX/
  );
  const corrected=await invoke("POST","",{
    action:"updateReviewInvoice",id:submitted.id,
    lines:[{...read("documents/"+submitted.id).lines[0],warehouseCode:"WH-WAREHOUSE-FIX"}]
  });
  assert.equal(corrected.status,"pending_review");
  assert.equal(corrected.errors.some(error=>error.includes("WH-MISSING-FIX")),false);
  const posted=await invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"valid warehouse"});
  assert.equal(posted.status,"posted");
  assert.equal(read("inventory/balances/WH-WAREHOUSE-FIX/ITEM-WAREHOUSE-FIX").quantity,2,"stock posts to the warehouse selected on the invoice line");

  write("vendors/VENDOR-STALE-FINGERPRINT",{code:"VENDOR-STALE-FINGERPRINT",name:"Stale Fingerprint Supplier",partyType:"vendor"});
  const staleInvoiceData={
    action:"submitInvoice",type:"purchase",date:"2026-12-01",number:"PUR-STALE-FINGERPRINT-01",
    partyId:"VENDOR-STALE-FINGERPRINT",partyName:"Stale Fingerprint Supplier",currency:"EGP",taxCode:"VAT-IN-14",taxRate:14,
    lines:[{description:"Service retry after cancellation",kind:"service",accountCode:"6100",quantity:1,unitPrice:250}]
  };
  const first=await invoke("POST","",staleInvoiceData);
  const firstDocument=read("documents/"+first.id);
  assert.equal(first.status,"pending_review");
  await invoke("POST","",{action:"deleteInvoice",id:first.id,reason:"Remove incorrect first attempt"});
  assert.equal(read("documents/"+first.id),null,"the deleted first upload is removed from the documents collection");
  write("documentFingerprints/"+firstDocument.fingerprint,{documentId:first.id,createdAt:Date.now()});
  const retry=await invoke("POST","",staleInvoiceData);
  assert.equal(retry.status,"pending_review","a fingerprint pointing to a deleted invoice is not a live duplicate");
  assert.deepEqual(retry.warnings,[]);
  assert.equal(retry.id===first.id,false);
  assert.equal(read("documentFingerprints/"+firstDocument.fingerprint),null,"the stale fingerprint is cleared when the retry is submitted");

  // Simulate an invoice that was already marked duplicate by the older implementation.
  write("documents/"+retry.id+"/status","duplicate_review");
  write("documents/"+retry.id+"/duplicateOf",first.id);
  write("documents/"+retry.id+"/warnings",["مستند مشابه مسجل سابقًا: "+first.id]);
  write("documentFingerprints/"+firstDocument.fingerprint,{documentId:first.id,createdAt:Date.now()});
  const approvedRetry=await invoke("POST","",{action:"review",id:retry.id,decision:"approve",reason:"old duplicate marker points to cancelled invoice"});
  assert.equal(approvedRetry.status,"posted","approval rechecks an old duplicate_review marker and permits the invoice when its linked record has been deleted");
  assert.equal(read("documents/"+retry.id+"/status"),"posted");
});


test("treasury vouchers use unique document numbers, support reviewer journal edits and settle linked invoices only on approval", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/4100",{code:"4100",name:"Treasury Test Sales Revenue",type:"revenue",nature:"credit",active:true,isGroup:false});
  const customerId="TREASURY-LINK-CUSTOMER-20261202";
  write("parties/"+customerId,{code:customerId,name:"Treasury Link Customer",partyType:"customer",active:true});
  write("clients/"+customerId,{code:customerId,name:"Treasury Link Customer",customerName:"Treasury Link Customer",status:"active"});
  const invoice=await invoke("POST","",{
    action:"submitInvoice",type:"sales",date:"2026-11-20",number:"TREASURY-LINK-20261202",
    partyId:customerId,partyName:"Treasury Link Customer",currency:"EGP",taxRate:0,
    lines:[{description:"Treasury linked service",kind:"service",incomeAccountCode:"4100",quantity:1,unitPrice:100}]
  });
  assert.equal(invoice.status,"pending_review");
  const invoiceApproval=await invoke("POST","",{action:"review",id:invoice.id,decision:"approve",reason:"post treasury link invoice"});
  assert.equal(invoiceApproval.status,"posted");
  const invoiceTotal=Number(read("documents/"+invoice.id).total||read("documents/"+invoice.id).totals.total);
  const receipt=await invoke("POST","",{
    action:"submitCash",movementType:"customer_receipt",date:"2026-11-20",amount:invoiceTotal,currency:"EGP",
    partyId:customerId,partyName:"Treasury Link Customer",cashAccountCode:"1110",linkedInvoiceId:invoice.id,
    description:"Receipt linked to a specific open invoice"
  });
  assert.equal(receipt.status,"pending_review");
  assert.match(receipt.documentNumber,/^RCPT-20261120-CASH[A-Z0-9]{32}$/);
  assert.equal(read("documents/"+invoice.id).paidAmount||0,0,"a pending receipt must not change the paid amount on the invoice");
  const otherReceipt=await invoke("POST","",{
    action:"submitCash",movementType:"other_receipt",date:"2026-11-20",amount:7,currency:"EGP",
    cashAccountCode:"1110",offsetAccountCode:"4100",description:"Second receipt number check"
  });
  assert.notEqual(otherReceipt.documentNumber,receipt.documentNumber,"two treasury vouchers must never share a document number");
  assert.match(otherReceipt.documentNumber,/^RCPT-20261120-CASH[A-Z0-9]{32}$/);
  const edited=await invoke("POST","",{
    action:"updateReviewCash",id:otherReceipt.id,
    journalLines:[
      {accountCode:"1110",debit:7,credit:0,description:"إيصال نقدية معدل"},
      {accountCode:"4100",debit:0,credit:7,description:"إيراد معدل"}
    ]
  });
  assert.equal(edited.success,true);
  const otherPosted=await invoke("POST","",{action:"review",id:otherReceipt.id,decision:"approve",reason:"approve edited cash journal"});
  assert.equal(otherPosted.status,"posted");
  const otherJournal=read("journals/"+otherPosted.journalId);
  assert.ok(otherJournal.lines.some(line=>line.accountCode==="1110"&&line.debit===7&&line.description==="إيصال نقدية معدل"),"reviewer changes must be used by the posted journal");
  const receiptPosted=await invoke("POST","",{action:"review",id:receipt.id,decision:"approve",reason:"approve linked customer receipt"});
  assert.equal(receiptPosted.status,"posted");
  const settledInvoice=read("documents/"+invoice.id);
  assert.equal(settledInvoice.paidAmount,invoiceTotal,"the linked invoice is updated only after the cash voucher is approved");
  assert.equal(settledInvoice.paymentStatus,"paid");
  assert.equal(read("documents/"+receipt.id).linkedInvoiceAppliedAmount,invoiceTotal);
});


test("treasury cash and manual bank journals link legacy unpaid invoices by customer or supplier and reduce remaining once posted", async () => {
  await invoke("GET","?resource=bootstrap");
  const customerId="LEGACY-LINK-CUSTOMER-20261203";
  const customerJournalId="LEGACY-AR-JOURNAL-20261203";
  write("parties/"+customerId,{code:customerId,name:"Legacy Link Customer",partyType:"customer",active:true});
  write("clients/"+customerId,{code:customerId,name:"Legacy Link Customer",status:"active"});
  const customerLegacyInvoice={id:customerJournalId,number:"OLD-AR-077",type:"journal",sourceType:"legacyImport",date:"2026-11-15",status:"posted",reference:"OLD-AR-077",lines:[
   {accountCode:"1210",debit:700,credit:0,partyType:"customer",partyId:customerId,sourceInvoiceNumber:"OLD-AR-077"},
   {accountCode:"4100",debit:0,credit:700,description:"Old sales invoice"}
  ]};
  write("journals/"+customerJournalId,customerLegacyInvoice);
  write("periods/2026-11/entries/"+customerJournalId,customerLegacyInvoice);
  const legacyCashLink="LEGACY-JOURNAL-"+customerJournalId;
  const receipt=await invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-12-03",amount:250,currency:"EGP",partyId:customerId,partyName:"Legacy Link Customer",cashAccountCode:"1110",linkedInvoiceId:legacyCashLink,description:"Receipt against archived invoice",journalLines:[
   {accountCode:"1110",debit:250,credit:0,description:"Receipt against archived invoice"},
   {accountCode:"1210",debit:0,credit:250,description:"Legacy invoice allocation",partyType:"customer",partyId:customerId}
  ]});
  assert.equal(receipt.status,"pending_review");
  assert.equal(read("documents/"+receipt.id).linkedInvoiceSourceType,"legacyJournal");
  assert.equal(read("documents/"+receipt.id).linkedInvoiceNumber,"OLD-AR-077");
  assert.equal(read("documents/"+receipt.id).linkedInvoiceAppliedAmount,undefined,"a pending voucher does not settle the legacy invoice");
  const receiptPosted=await invoke("POST","",{action:"review",id:receipt.id,decision:"approve",reason:"approve synthetic legacy invoice receipt"});
  assert.equal(receiptPosted.status,"posted");
  const cashJournal=read("journals/"+receiptPosted.journalId);
  const cashAllocation=cashJournal.lines.find(line=>line.accountCode==="1210");
  assert.equal(cashAllocation.credit,250);
  assert.equal(cashAllocation.linkedInvoiceId,legacyCashLink);
  assert.equal(cashAllocation.linkedInvoiceNumber,"OLD-AR-077");
  assert.equal(read("documents/"+receipt.id).linkedInvoiceAppliedAmount,250);

  const bankJournal=await invoke("POST","",{action:"submitJournal",date:"2026-12-03",description:"Manual bank collection against archived invoice",reference:"BANK-OLD-077",currency:"EGP",lines:[
   {accountCode:"1120",description:"Bank receipt",debit:100,credit:0},
   {accountCode:"1210",description:"Settle legacy invoice",debit:0,credit:100,partyType:"customer",partyId:customerId,linkedInvoiceId:legacyCashLink}
  ]});
  assert.equal(bankJournal.status,"pending_review");
  const bankPosted=await invoke("POST","",{action:"review",id:bankJournal.id,decision:"approve",reason:"approve synthetic linked bank journal"});
  assert.equal(bankPosted.status,"posted");
  const postedBankJournal=read("journals/"+bankPosted.journalId);
  const bankAllocation=postedBankJournal.lines.find(line=>line.accountCode==="1210");
  assert.equal(bankAllocation.linkedInvoiceId,legacyCashLink);
  assert.equal(bankAllocation.linkedInvoiceNumber,"OLD-AR-077");
  assert.equal(read("ledger/1210/2026-12/"+bankPosted.journalId+"_2").linkedInvoiceId,legacyCashLink);

  const overallocatedJournal=await invoke("POST","",{action:"submitJournal",date:"2026-12-03",description:"Multiple lines allocated to one old invoice",currency:"EGP",lines:[
   {accountCode:"1120",debit:351,credit:0},
   {accountCode:"1210",debit:0,credit:200,partyType:"customer",partyId:customerId,linkedInvoiceId:legacyCashLink},
   {accountCode:"1210",debit:0,credit:151,partyType:"customer",partyId:customerId,linkedInvoiceId:legacyCashLink}
  ]});
  assert.equal(overallocatedJournal.status,"pending_review");
  await assert.rejects(invoke("POST","",{action:"review",id:overallocatedJournal.id,decision:"approve",reason:"combined amount exceeds remaining invoice balance"}),/إجمالي القيد يتجاوز المتبقي/);
  assert.equal(read("documents/"+overallocatedJournal.id).status,"pending_review","rejected approval attempt must not post any ledger effect");

  await assert.rejects(
   invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-12-03",amount:351,currency:"EGP",partyId:customerId,partyName:"Legacy Link Customer",cashAccountCode:"1110",linkedInvoiceId:legacyCashLink,description:"Exceeds remaining legacy invoice balance"}),
   /أكبر من المتبقي/
  );

  const dailyInvoiceId="MANUAL-DAILY-AR-20261203";
  const dailyInvoice={id:dailyInvoiceId,number:"DAILY-AR-011",type:"journal",sourceType:"manual",date:"2026-11-17",status:"posted",reference:"DAILY-AR-011",lines:[
   {accountCode:"1210",debit:180,credit:0,partyType:"customer",partyId:customerId,sourceInvoiceNumber:"DAILY-AR-011"},
   {accountCode:"4100",debit:0,credit:180,description:"Manual daily journal customer invoice"}
  ]};
  write("journals/"+dailyInvoiceId,dailyInvoice);
  write("periods/2026-11/entries/"+dailyInvoiceId,dailyInvoice);
  const dailyReceipt=await invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-12-03",amount:100,currency:"EGP",partyId:customerId,partyName:"Legacy Link Customer",cashAccountCode:"1110",linkedInvoiceId:"LEGACY-JOURNAL-"+dailyInvoiceId,description:"Receipt against daily journal invoice"});
  const dailyReceiptPosted=await invoke("POST","",{action:"review",id:dailyReceipt.id,decision:"approve",reason:"approve synthetic daily journal invoice receipt"});
  assert.equal(dailyReceiptPosted.status,"posted");
  const dailyAllocation=read("journals/"+dailyReceiptPosted.journalId).lines.find(line=>line.accountCode==="1210");
  assert.equal(dailyAllocation.credit,100);
  assert.equal(dailyAllocation.linkedInvoiceId,"LEGACY-JOURNAL-"+dailyInvoiceId);
  assert.equal(dailyAllocation.linkedInvoiceNumber,"DAILY-AR-011");

  const vendorId="LEGACY-LINK-VENDOR-20261203",vendorJournalId="LEGACY-AP-JOURNAL-20261203";
  write("parties/"+vendorId,{code:vendorId,name:"Legacy Link Vendor",partyType:"vendor",active:true});
  write("vendors/"+vendorId,{code:vendorId,name:"Legacy Link Vendor",status:"active"});
  const vendorLegacyInvoice={id:vendorJournalId,number:"OLD-AP-099",type:"journal",sourceType:"legacyImport",date:"2026-11-16",status:"posted",reference:"OLD-AP-099",lines:[
   {accountCode:"281",debit:0,credit:800,partyType:"vendor",partyId:vendorId,sourceInvoiceNumber:"OLD-AP-099"},
   {accountCode:"6100",debit:800,credit:0,description:"Old supplier expense"}
  ]};
  write("journals/"+vendorJournalId,vendorLegacyInvoice);
  write("periods/2026-11/entries/"+vendorJournalId,vendorLegacyInvoice);
  const legacyVendorLink="LEGACY-JOURNAL-"+vendorJournalId;
  const payment=await invoke("POST","",{action:"submitCash",movementType:"supplier_payment",date:"2026-12-03",amount:300,currency:"EGP",partyId:vendorId,partyName:"Legacy Link Vendor",cashAccountCode:"1110",linkedInvoiceId:legacyVendorLink,description:"Payment against archived supplier invoice"});
  const paymentPosted=await invoke("POST","",{action:"review",id:payment.id,decision:"approve",reason:"approve synthetic supplier settlement"});
  assert.equal(paymentPosted.status,"posted");
  const supplierJournal=read("journals/"+paymentPosted.journalId);
  const supplierAllocation=supplierJournal.lines.find(line=>line.accountCode==="281");
  assert.equal(supplierAllocation.debit,300);
  assert.equal(supplierAllocation.linkedInvoiceId,legacyVendorLink);
  await assert.rejects(
   invoke("POST","",{action:"submitCash",movementType:"supplier_payment",date:"2026-12-03",amount:501,currency:"EGP",partyId:vendorId,partyName:"Legacy Link Vendor",cashAccountCode:"1110",linkedInvoiceId:legacyVendorLink,description:"Exceeds remaining supplier invoice"}),
   /أكبر من المتبقي/
  );
});


test("supplier and customer refunds cannot exceed their available advance balances", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/1240",{code:"1240",name:"Supplier Advance",type:"asset",nature:"debit",active:true,isGroup:false,subledgerType:"vendor"});
  write("chartOfAccounts/2130",{code:"2130",name:"Customer Advance",type:"liability",nature:"credit",active:true,isGroup:false,subledgerType:"customer"});
  const vendor="REFUND-VENDOR-TEST";
  const customer="REFUND-CUSTOMER-TEST";
  write("vendors/"+vendor,{code:vendor,name:"Refund Vendor",status:"active"});
  write("parties/"+vendor,{code:vendor,name:"Refund Vendor",partyType:"vendor",active:true});
  write("clients/"+customer,{code:customer,name:"Refund Customer",status:"active"});
  write("parties/"+customer,{code:customer,name:"Refund Customer",partyType:"customer",active:true});
  write("partyLedger/vendor/"+vendor+"/2026-11/OPEN-ADV",{accountCode:"1240",partyType:"vendor",partyId:vendor,debit:50,credit:0});
  write("partyLedger/customer/"+customer+"/2026-11/OPEN-ADV",{accountCode:"2130",partyType:"customer",partyId:customer,debit:0,credit:35});
  const supplierRefund=await invoke("POST","",{action:"submitCash",movementType:"supplier_refund",date:"2026-11-20",amount:20,currency:"EGP",partyId:vendor,cashAccountCode:"1110",description:"Vendor returns part of an advance"});
  const supplierPosted=await invoke("POST","",{action:"review",id:supplierRefund.id,decision:"approve",reason:"supplier refund"});
  assert.equal(supplierPosted.status,"posted");
  assert.ok(read("journals/"+supplierPosted.journalId).lines.some(line=>line.accountCode==="1240"&&line.credit===20&&line.partyId===vendor));
  const excessiveSupplierRefund=await invoke("POST","",{action:"submitCash",movementType:"supplier_refund",date:"2026-11-20",amount:40,currency:"EGP",partyId:vendor,cashAccountCode:"1110",description:"Excess vendor refund"});
  await assert.rejects(invoke("POST","",{action:"review",id:excessiveSupplierRefund.id,decision:"approve",reason:"must not exceed supplier advance"}),/أكبر من رصيد الدفعات المقدمة/);
  const customerRefund=await invoke("POST","",{action:"submitCash",movementType:"customer_refund",date:"2026-11-20",amount:15,currency:"EGP",partyId:customer,cashAccountCode:"1110",description:"Return part of customer advance"});
  const customerPosted=await invoke("POST","",{action:"review",id:customerRefund.id,decision:"approve",reason:"customer refund"});
  assert.equal(customerPosted.status,"posted");
  assert.ok(read("journals/"+customerPosted.journalId).lines.some(line=>line.accountCode==="2130"&&line.debit===15&&line.partyId===customer));
  const excessiveCustomerRefund=await invoke("POST","",{action:"submitCash",movementType:"customer_refund",date:"2026-11-20",amount:25,currency:"EGP",partyId:customer,cashAccountCode:"1110",description:"Excess customer refund"});
  await assert.rejects(invoke("POST","",{action:"review",id:excessiveCustomerRefund.id,decision:"approve",reason:"must not exceed customer advance"}),/أكبر من رصيد الدفعات المقدمة/);
});


test("project stock issues create a review journal, trace linked supplier purchases and change stock only after approval", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/5100",{code:"5100",name:"Cost of goods sold",type:"expense",nature:"debit",parentCode:"5",active:true});
  write("chartOfAccounts/1300",{code:"1300",name:"Inventory",type:"asset",nature:"debit",parentCode:"1",active:true});

  const projectCode="PRJ-STOCK-ISSUE-20261206";
  const costCenterCode="CC-STOCK-ISSUE-20261206";
  const supplierId="VENDOR-STOCK-ISSUE-20261206";
  const itemCode="ITEM-STOCK-ISSUE-20261206";
  const warehouseCode="WH-STOCK-ISSUE-20261206";
  write("projects/"+projectCode,{code:projectCode,name:"Project stock issue test",vendorCodes:[supplierId],clientCodes:[]});
  write("costCenters/"+costCenterCode,{code:costCenterCode,name:"Project stock issue cost center",projectCode,isProjectCenter:true,active:true});
  write("items/"+itemCode,{code:itemCode,name:"Project material",active:true,unit:"piece"});
  write("warehouses/"+warehouseCode,{code:warehouseCode,name:"Project warehouse",active:true});
  write("inventory/balances/"+warehouseCode+"/"+itemCode,{quantity:10,value:1000,averageCost:100});
  write("documents/PUR-STOCK-ISSUE-SOURCE",{id:"PUR-STOCK-ISSUE-SOURCE",type:"invoice",invoiceType:"purchase",status:"posted",number:"PUR-STOCK-ISSUE-SOURCE",date:"2026-12-01",partyId:supplierId,partyName:"Project linked supplier",journalId:"JRN-STOCK-ISSUE-SOURCE",lines:[{kind:"stock",itemCode,quantity:10,unitPrice:100,warehouseCode}]});
  write("journals/JRN-STOCK-ISSUE-SOURCE",{id:"JRN-STOCK-ISSUE-SOURCE",type:"journal",status:"posted",number:"JRN-STOCK-ISSUE-SOURCE",date:"2026-12-01",lines:[]});
  write("inventory/movements/MOV-STOCK-ISSUE-SOURCE",{id:"MOV-STOCK-ISSUE-SOURCE",date:"2026-12-01",kind:"purchase",quantity:10,value:1000,unitCost:100,itemCode,warehouseCode,invoiceId:"PUR-STOCK-ISSUE-SOURCE",journalId:"JRN-STOCK-ISSUE-SOURCE",supplierId,supplierName:"Project linked supplier",sourcePurchaseInvoiceId:"PUR-STOCK-ISSUE-SOURCE",sourcePurchaseInvoiceNumber:"PUR-STOCK-ISSUE-SOURCE"});

  const request=await invoke("POST","",{action:"submitStockIssue",scope:"project",projectCode,date:"2026-12-06",description:"Issue project material",lines:[{itemCode,warehouseCode,quantity:2,unitCost:100,description:"Project material"}]});
  assert.equal(request.status,"pending_review");
  const issue=read("documents/"+request.id);
  assert.equal(issue.type,"journal");
  assert.equal(issue.sourceType,"stockIssue");
  assert.equal(issue.stockIssueChange.scope,"project");
  assert.equal(issue.stockIssueChange.projectCode,projectCode);
  assert.equal(issue.stockIssueChange.lines[0].supplierAllocations[0].supplierId,supplierId);
  assert.equal(issue.stockIssueChange.lines[0].supplierAllocations[0].sourcePurchaseInvoiceId,"PUR-STOCK-ISSUE-SOURCE");
  assert.equal(issue.lines.some(line=>line.accountCode==="5100"&&line.debit===200),true);
  assert.equal(issue.lines.some(line=>line.accountCode==="1300"&&line.credit===200),true);
  assert.equal(read("inventory/balances/"+warehouseCode+"/"+itemCode).quantity,10,"stock must remain unchanged while the issue is waiting for review");
  assert.equal(read("inventory/balances/"+warehouseCode+"/"+itemCode).value,1000);

  const approved=await invoke("POST","",{action:"review",id:request.id,decision:"approve",reason:"Approve project issue"});
  assert.equal(approved.status,"posted");
  assert.equal(read("journals/"+request.id).status,"posted");
  assert.equal(read("inventory/balances/"+warehouseCode+"/"+itemCode).quantity,8);
  assert.equal(read("inventory/balances/"+warehouseCode+"/"+itemCode).value,800);
  const movement=Object.values(read("inventory/movements")||{}).find(row=>row&&row.stockIssueId===request.id);
  assert.ok(movement,"the stock issue must create a movement linked to its journal document");
  assert.equal(movement.journalId,request.id);
  assert.equal(movement.sourcePurchaseInvoices[0],"PUR-STOCK-ISSUE-SOURCE");
  assert.ok(read("ledger/5100/2026-12/"+request.id+"_1"),"the issue expense must be posted to the GL ledger");
  assert.ok(read("costLedger/"+projectCode+"/2026-12/"+request.id+"_1"),"the issue must be included in the project cost ledger");
});

test("manual sales journals cannot be approved before a linked stock issue and COGS journal are created", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/1210",{code:"1210",name:"Accounts receivable",type:"asset",nature:"debit",parentCode:"12",active:true,isControl:true,subledgerType:"customer"});
  write("chartOfAccounts/4100",{code:"4100",name:"Sales revenue",type:"revenue",nature:"credit",parentCode:"4",active:true});
  write("chartOfAccounts/2110",{code:"2110",name:"Output VAT",type:"liability",nature:"credit",parentCode:"21",active:true});
  write("chartOfAccounts/5100",{code:"5100",name:"Cost of goods sold",type:"expense",nature:"debit",parentCode:"5",active:true});
  write("chartOfAccounts/1300",{code:"1300",name:"Inventory",type:"asset",nature:"debit",parentCode:"1",active:true});

  const projectCode="PRJ-MANUAL-SALE-COGS-20261206";
  const costCenterCode="CC-MANUAL-SALE-COGS-20261206";
  const supplierId="VENDOR-MANUAL-SALE-COGS-20261206";
  const customerId="CUSTOMER-MANUAL-SALE-COGS-20261206";
  const itemCode="ITEM-MANUAL-SALE-COGS-20261206";
  const warehouseCode="WH-MANUAL-SALE-COGS-20261206";
  write("projects/"+projectCode,{code:projectCode,name:"Manual sales project",vendorCodes:[supplierId],clientCodes:[customerId]});
  write("costCenters/"+costCenterCode,{code:costCenterCode,name:"Manual sales project center",projectCode,isProjectCenter:true,active:true});
  write("parties/"+customerId,{code:customerId,name:"Manual sale customer",partyType:"customer",active:true});
  write("items/"+itemCode,{code:itemCode,name:"Manual sale material",active:true,unit:"piece"});
  write("warehouses/"+warehouseCode,{code:warehouseCode,name:"Manual sale warehouse",active:true});
  write("inventory/balances/"+warehouseCode+"/"+itemCode,{quantity:5,value:500,averageCost:100});
  write("documents/PUR-MANUAL-SALE-SOURCE",{id:"PUR-MANUAL-SALE-SOURCE",type:"invoice",invoiceType:"purchase",status:"posted",number:"PUR-MANUAL-SALE-SOURCE",date:"2026-12-01",partyId:supplierId,partyName:"Manual sale supplier",journalId:"JRN-MANUAL-SALE-SOURCE",lines:[{kind:"stock",itemCode,quantity:5,unitPrice:100,warehouseCode}]});

  const sale=await invoke("POST","",{action:"submitJournal",date:"2026-12-06",description:"Manual project sale",reference:"MANUAL-SALE-COGS",lines:[
    {accountCode:"1210",debit:228,credit:0,partyType:"customer",partyId:customerId,partyName:"Manual sale customer",costCenterId:costCenterCode},
    {accountCode:"4100",debit:0,credit:200,costCenterId:costCenterCode,description:"Manual sale revenue"},
    {accountCode:"2110",debit:0,credit:28,description:"Output VAT"}
  ]});
  assert.equal(sale.status,"pending_review");
  const saleJournal=read("documents/"+sale.id);
  assert.equal(saleJournal.lines.find(line=>line.accountCode==="4100").projectCode,projectCode,"the project must be inferred from the selected cost center");
  await assert.rejects(
    invoke("POST","",{action:"review",id:sale.id,decision:"approve",reason:"Should require COGS"}),
    /لا يمكن اعتماد قيد المبيعات اليدوي قبل إنشاء قيد تكلفة/
  );

  const cogs=await invoke("POST","",{action:"submitStockIssue",scope:"project",projectCode,sourceSalesJournalId:sale.id,date:"2026-12-06",description:"COGS for manual sales journal",lines:[{itemCode,warehouseCode,quantity:2,unitCost:100,description:"Sold material"}]});
  assert.equal(cogs.status,"pending_review");
  assert.equal(read("documents/"+sale.id+"/relatedCogsJournalId"),cogs.id);
  assert.equal(read("inventory/balances/"+warehouseCode+"/"+itemCode).quantity,5);
  const postedSale=await invoke("POST","",{action:"review",id:sale.id,decision:"approve",reason:"Approve sale after linking COGS"});
  assert.equal(postedSale.status,"posted");
  const postedCogs=await invoke("POST","",{action:"review",id:cogs.id,decision:"approve",reason:"Approve COGS"});
  assert.equal(postedCogs.status,"posted");
  assert.equal(read("documents/"+sale.id+"/cogsJournalPostedAt")>0,true);
  assert.equal(read("inventory/balances/"+warehouseCode+"/"+itemCode).quantity,3);
  assert.ok(read("ledger/5100/2026-12/"+cogs.id+"_1"));
  assert.ok(read("costLedger/"+projectCode+"/2026-12/"+cogs.id+"_1"));
});


test("party settlement allocations safely match unlinked customer and supplier payments to invoices and can be reversed", async () => {
  await invoke("GET","?resource=bootstrap");
  const customerId="SETTLEMENT-CUSTOMER-20261208",customerInvoiceA="SETTLEMENT-CUST-INV-A",customerInvoiceB="SETTLEMENT-CUST-INV-B",customerPaymentId="SETTLEMENT-CUST-PAY-01",customerJournalId="SETTLEMENT-CUST-JRN-01";
  write("parties/"+customerId,{code:customerId,name:"Settlement Customer",partyType:"customer",active:true});
  write("clients/"+customerId,{code:customerId,name:"Settlement Customer",status:"active"});
  write("documents/"+customerInvoiceA,{id:customerInvoiceA,type:"invoice",invoiceType:"sales",status:"posted",number:"SET-C-001",date:"2026-11-01",partyId:customerId,partyName:"Settlement Customer",total:500,totals:{total:500},paidAmount:0});
  write("documents/"+customerInvoiceB,{id:customerInvoiceB,type:"invoice",invoiceType:"sales",status:"posted",number:"SET-C-002",date:"2026-11-02",partyId:customerId,partyName:"Settlement Customer",total:200,totals:{total:200},paidAmount:0});
  const customerJournal={id:customerJournalId,type:"journal",number:"SET-J-C-01",sourceType:"cash",sourceId:customerPaymentId,date:"2026-11-20",status:"posted",lines:[
    {accountCode:"1110",debit:300,credit:0,description:"Customer collection"},
    {accountCode:"1210",debit:0,credit:300,description:"Unallocated customer receipt",partyType:"customer",partyId:customerId}
  ]};
  write("journals/"+customerJournalId,customerJournal);
  write("documents/"+customerPaymentId,{id:customerPaymentId,type:"cash",status:"posted",movementType:"customer_receipt",date:"2026-11-20",documentNumber:"RCPT-SET-01",amount:300,partyType:"customer",partyId:customerId,partyName:"Settlement Customer",cashAccountCode:"1110",journalId:customerJournalId,description:"Customer receipt"});
  const first=await invoke("POST","",{action:"allocateSettlement",partyType:"customer",partyId:customerId,invoiceId:customerInvoiceA,paymentId:customerPaymentId,amount:200});
  assert.equal(first.success,true);
  assert.equal(first.item.status,"allocated");
  assert.equal(read("settlementAllocations/"+first.item.id).amount,200);
  const second=await invoke("POST","",{action:"allocateSettlement",partyType:"customer",partyId:customerId,invoiceId:customerInvoiceB,paymentId:customerPaymentId,amount:50});
  assert.equal(second.success,true,"one payment can be split across more than one invoice");
  await assert.rejects(
    invoke("POST","",{action:"allocateSettlement",partyType:"customer",partyId:customerId,invoiceId:customerInvoiceB,paymentId:customerPaymentId,amount:51}),
    /الجزء غير الموزع من السداد/
  );
  await assert.rejects(
    invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-12-01",amount:301,currency:"EGP",partyId:customerId,partyName:"Settlement Customer",cashAccountCode:"1110",linkedInvoiceId:customerInvoiceA,description:"Must respect the reconciliation allocation"}),
    /المبلغ أكبر من المتبقي/
  );
  assert.deepEqual(read("journals/"+customerJournalId).lines,customerJournal.lines,"allocation must not change a posted journal");
  const reversedCustomerJournal={...customerJournal,reversedByJournalId:"SETTLEMENT-CUSTOMER-REVERSAL"};
  write("journals/"+customerJournalId,reversedCustomerJournal);
  await assert.rejects(
    invoke("POST","",{action:"submitCash",movementType:"customer_receipt",date:"2026-12-02",amount:501,currency:"EGP",partyId:customerId,partyName:"Settlement Customer",cashAccountCode:"1110",linkedInvoiceId:customerInvoiceA,description:"A reversed payment allocation must no longer reduce the invoice"}),
    /المبلغ أكبر من المتبقي/
  );
  write("journals/"+customerJournalId,customerJournal);
  const reversed=await invoke("POST","",{action:"reverseSettlementAllocation",id:first.item.id,reason:"test reversal"});
  assert.equal(reversed.item.status,"reversed");
  const afterReverse=await invoke("POST","",{action:"allocateSettlement",partyType:"customer",partyId:customerId,invoiceId:customerInvoiceA,paymentId:customerPaymentId,amount:250});
  assert.equal(afterReverse.success,true,"reversing a match restores both invoice and payment available balances");

  const vendorId="SETTLEMENT-VENDOR-20261208",vendorInvoiceId="SETTLEMENT-VENDOR-INV-01",vendorPaymentId="SETTLEMENT-VENDOR-PAY-01",vendorJournalId="SETTLEMENT-VENDOR-JRN-01";
  write("parties/"+vendorId,{code:vendorId,name:"Settlement Vendor",partyType:"vendor",active:true});
  write("vendors/"+vendorId,{code:vendorId,name:"Settlement Vendor",status:"active"});
  write("documents/"+vendorInvoiceId,{id:vendorInvoiceId,type:"invoice",invoiceType:"purchase",status:"posted",number:"SET-V-001",date:"2026-11-03",partyId:vendorId,partyName:"Settlement Vendor",total:600,totals:{total:600},paidAmount:0});
  const vendorJournal={id:vendorJournalId,type:"journal",number:"SET-J-V-01",sourceType:"cash",sourceId:vendorPaymentId,date:"2026-11-22",status:"posted",lines:[
    {accountCode:"281",debit:250,credit:0,description:"Unallocated supplier payment",partyType:"vendor",partyId:vendorId},
    {accountCode:"1110",debit:0,credit:250,description:"Supplier payment"}
  ]};
  write("journals/"+vendorJournalId,vendorJournal);
  write("documents/"+vendorPaymentId,{id:vendorPaymentId,type:"cash",status:"posted",movementType:"supplier_payment",date:"2026-11-22",documentNumber:"PAY-SET-01",amount:250,partyType:"vendor",partyId:vendorId,partyName:"Settlement Vendor",cashAccountCode:"1110",journalId:vendorJournalId,description:"Supplier payment"});
  const vendorAllocation=await invoke("POST","",{action:"allocateSettlement",partyType:"vendor",partyId:vendorId,invoiceId:vendorInvoiceId,paymentId:vendorPaymentId,amount:200});
  assert.equal(vendorAllocation.success,true);
  assert.equal(vendorAllocation.invoiceOutstanding,400);
  assert.equal(vendorAllocation.paymentAvailable,50);
  await assert.rejects(
    invoke("POST","",{action:"allocateSettlement",partyType:"vendor",partyId:vendorId,invoiceId:vendorInvoiceId,paymentId:vendorPaymentId,amount:51}),
    /الجزء غير الموزع من السداد/
  );
  await assert.rejects(
    invoke("POST","",{action:"allocateSettlement",partyType:"vendor",partyId:vendorId,invoiceId:vendorInvoiceId,paymentId:customerPaymentId,amount:10}),
    /نوع سند الخزينة لا يطابق/
  );
  const settlements=await invoke("GET","?resource=settlements");
  assert.ok(Object.values(settlements.items).some(item=>item.id===vendorAllocation.item.id));
});

test("party reconciliation allocation requires edit permission and rejects payments assigned to a different party", async () => {
  const customerId="SETTLEMENT-SECURE-CUSTOMER",otherCustomerId="SETTLEMENT-SECURE-OTHER",invoiceId="SETTLEMENT-SECURE-INVOICE",paymentId="SETTLEMENT-SECURE-PAYMENT",journalId="SETTLEMENT-SECURE-JOURNAL";
  write("documents/"+invoiceId,{id:invoiceId,type:"invoice",invoiceType:"sales",status:"posted",number:"SEC-SET-001",date:"2026-11-01",partyId:customerId,total:100,totals:{total:100}});
  const journal={id:journalId,number:"SEC-SET-JRN",sourceType:"cash",sourceId:paymentId,date:"2026-11-02",status:"posted",lines:[
    {accountCode:"1110",debit:100,credit:0},
    {accountCode:"1210",debit:0,credit:100,partyType:"customer",partyId:otherCustomerId}
  ]};
  write("journals/"+journalId,journal);
  write("documents/"+paymentId,{id:paymentId,type:"cash",status:"posted",movementType:"customer_receipt",partyId:otherCustomerId,amount:100,journalId});
  const userProfile={uid:"settlement-viewer",role:"user",status:"active"},userClaims={sub:userProfile.uid};
  const viewPermissions={"financial_partyStatements":{view:true}};
  const userRequirePermission=(_profile,moduleName,action)=>{
    if(viewPermissions[moduleName]?.[action]!==true)throw new Error("Permission denied: "+moduleName+"."+action+".");
  };
  await assert.rejects(
    invoke("POST","",{action:"allocateSettlement",partyType:"customer",partyId:customerId,invoiceId,paymentId,amount:50},{profile:userProfile,claims:userClaims,hasPermission:(_profile,moduleName,action)=>viewPermissions[moduleName]?.[action]===true,requirePermission:userRequirePermission}),
    /Permission denied: financial_partyStatements.edit/
  );
  await assert.rejects(
    invoke("POST","",{action:"allocateSettlement",partyType:"customer",partyId:customerId,invoiceId,paymentId,amount:50}),
    /السداد مسجل على طرف تحليلي مختلف/
  );
  assert.equal(Object.keys(read("settlementAllocations")||{}).some(key=>read("settlementAllocations/"+key).invoiceId===invoiceId),false);
});

test("invoice approval accepts a stale zero-VAT primary override and expenses non-deductible VAT when selected", async () => {
  await invoke("GET","?resource=bootstrap");
  const vendorId="VENDOR-NONDEDUCTIBLE-VAT-20261208";
  write("vendors/"+vendorId,{code:vendorId,name:"Non-deductible VAT Supplier",partyType:"vendor"});
  write("chartOfAccounts/6501",{code:"6501",name:"Company operating expenses",type:"expense",nature:"debit",active:true,isGroup:false});

  const zeroVat=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-08",number:"PUR-ZERO-VAT-OVERRIDE-01",
    partyId:vendorId,partyName:"Non-deductible VAT Supplier",currency:"EGP",
    taxCode:"VAT-IN-14",taxRate:14,taxAmount:0,
    lines:[{description:"Internal company service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}],
    journalLineOverrides:{primaryVat:{accountCode:"6501",description:"Stale VAT override from previous edit"}}
  });
  assert.equal(zeroVat.status,"pending_review");
  assert.deepEqual(zeroVat.errors,[],"a stale primaryVat override must not block an invoice with zero VAT");
  const zeroVatPosted=await invoke("POST","",{action:"review",id:zeroVat.id,decision:"approve",reason:"approve invoice without VAT"});
  assert.equal(zeroVatPosted.status,"posted");
  const zeroVatJournal=read("journals/"+zeroVatPosted.journalId);
  assert.equal(zeroVatJournal.lines.some(line=>line.description==="Stale VAT override from previous edit"),false,"a stale VAT override is not posted when the VAT amount is zero");
  assert.equal(zeroVatJournal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0),100);
  assert.equal(zeroVatJournal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0),100);

  const expensedVat=await invoke("POST","",{
    action:"submitInvoice",type:"purchase",date:"2026-12-08",number:"PUR-EXPENSE-VAT-01",
    partyId:vendorId,partyName:"Non-deductible VAT Supplier",currency:"EGP",
    taxCode:"VAT-IN-14",taxRate:14,taxAmount:14,
    lines:[{description:"Internal company service",kind:"service",accountCode:"6100",quantity:1,unitPrice:100}],
    journalLineOverrides:{primaryVat:{accountCode:"6501",description:"Non-deductible VAT charged to expenses"}}
  });
  assert.equal(expensedVat.status,"pending_review");
  assert.deepEqual(expensedVat.errors,[],"the primary VAT line may be reclassified to an active expense account");
  const expensedVatRecord=read("documents/"+expensedVat.id);
  await invoke("POST","",{
    action:"updateReviewInvoice",id:expensedVat.id,
    invoice:{
      invoiceType:"purchase",date:expensedVatRecord.date,number:expensedVatRecord.number,
      partyId:vendorId,partyName:"Non-deductible VAT Supplier",currency:"EGP",
      taxCode:"VAT-IN-14",taxType:"vat_input",taxRate:14,taxAmount:14,
      otherTaxes:[],discount:0,projectCode:"",
      // The invoice editor sends empty analytic fields when a non-analytic expense account replaces the VAT control account.
      journalLineOverrides:{primaryVat:{accountCode:"6501",description:"Non-deductible VAT charged to expenses",partyType:"",partyId:""}}
    },
    lines:expensedVatRecord.lines||[],manualJournalLines:[]
  });
  const expensedVatPosted=await invoke("POST","",{action:"review",id:expensedVat.id,decision:"approve",reason:"treat supplier VAT as company expense"});
  assert.equal(expensedVatPosted.status,"posted");
  const expensedVatJournal=read("journals/"+expensedVatPosted.journalId);
  const expenseVatLine=expensedVatJournal.lines.find(line=>line.description==="Non-deductible VAT charged to expenses");
  assert.ok(expenseVatLine);
  assert.equal(expenseVatLine.accountCode,"6501");
  assert.equal(expenseVatLine.debit,14);
  assert.equal(expensedVatJournal.lines.some(line=>line.accountCode==="1410"&&line.debit===14),false,"non-deductible VAT must not be posted to the input VAT control account");
  assert.equal(expensedVatJournal.lines.reduce((sum,line)=>sum+Number(line.debit||0),0),114);
  assert.equal(expensedVatJournal.lines.reduce((sum,line)=>sum+Number(line.credit||0),0),114);
});

test("chart of accounts supports multi-level parent coding and rejects invalid or cyclic hierarchies", async () => {
  await invoke("GET","?resource=bootstrap");
  const saveAccount=(item,extra={})=>invoke("POST","",{action:"saveMaster",kind:"chartOfAccounts",item,...extra});
  const groupOne="MASTER-HIER-GROUP-01";
  const groupTwo="MASTER-HIER-GROUP-02";
  const leaf="MASTER-HIER-LEAF-01";
  const first=await saveAccount({code:groupOne,name:"Hierarchy test group one",type:"expense",nature:"debit",parentCode:"",isGroup:true});
  assert.equal(first.success,true);
  const second=await saveAccount({code:groupTwo,name:"Hierarchy test group two",type:"expense",nature:"debit",parentCode:groupOne,isGroup:true});
  assert.equal(second.success,true);
  const detail=await saveAccount({code:leaf,name:"Hierarchy test posting account",type:"expense",nature:"debit",parentCode:groupTwo,isGroup:false});
  assert.equal(detail.success,true);
  const bootstrap=await invoke("GET","?resource=bootstrap");
  assert.equal(bootstrap.chartOfAccounts[groupOne].parentCode||"","");
  assert.equal(bootstrap.chartOfAccounts[groupTwo].parentCode,groupOne);
  assert.equal(bootstrap.chartOfAccounts[leaf].parentCode,groupTwo);
  await assert.rejects(
    saveAccount({code:"MASTER-HIER-SELF-01",name:"Self parent",type:"expense",nature:"debit",parentCode:"MASTER-HIER-SELF-01",isGroup:true}),
    /أبًا لنفسه/
  );
  await assert.rejects(
    saveAccount({code:"MASTER-HIER-INVALID-PARENT",name:"Leaf as parent",type:"expense",nature:"debit",parentCode:leaf,isGroup:false}),
    /حسابًا تجميعيًا/
  );
  await assert.rejects(
    saveAccount({code:groupOne,name:"Hierarchy test group one",type:"expense",nature:"debit",parentCode:groupTwo,isGroup:true},{originalCode:groupOne}),
    /دورة/
  );
  await assert.rejects(
    saveAccount({code:groupTwo,name:"Hierarchy test group two",type:"expense",nature:"debit",parentCode:groupOne,isGroup:false},{originalCode:groupTwo}),
    /حساب فرعي/
  );
  assert.equal(read("chartOfAccounts/"+groupOne).parentCode||"","", "rejected cyclic update must preserve the original root account");
  assert.equal(read("chartOfAccounts/"+groupTwo).isGroup,true,"a group with children must remain a group");
});


test("unposting a purchase addition is blocked while its later stock issue is still posted, then both can be unposted without a negative stock balance", async () => {
  await invoke("GET","?resource=bootstrap");
  const invoiceId="INV-ADD-BEFORE-ISSUE-UNPOST-01",purchaseJournalId="JRN-PURCHASE-ADD-UNPOST-01";
  const issueId="JRN-STOCK-ISSUE-UNPOST-01",itemCode="ITEM-ADD-ISSUE-UNPOST-01";
  const purchaseLines=[
    {accountCode:"1300",debit:405824,credit:0,itemCode,warehouseCode:"default"},
    {accountCode:"281",debit:0,credit:405824,partyType:"vendor",partyId:"VENDOR-ADD-ISSUE-01"}
  ];
  const issueLines=[
    {accountCode:"5100",debit:405824,credit:0,itemCode,warehouseCode:"default"},
    {accountCode:"1300",debit:0,credit:405824,itemCode,warehouseCode:"default"}
  ];
  write("documents/"+invoiceId,{
    id:invoiceId,type:"invoice",invoiceType:"purchase",status:"posted",date:"2026-11-01",
    number:"PUR-ADD-ISSUE-UNPOST-01",journalId:purchaseJournalId,
    lines:[{kind:"stock",itemCode,quantity:10,unitPrice:40582.4}]
  });
  write("journals/"+purchaseJournalId,{
    id:purchaseJournalId,type:"journal",status:"posted",date:"2026-11-01",sourceType:"invoice",sourceId:invoiceId,lines:purchaseLines
  });
  const stockIssue={
    id:issueId,type:"journal",status:"posted",date:"2026-11-20",sourceType:"stockIssue",
    stockIssueChange:{scope:"internal",lines:[{itemCode,warehouseCode:"default",quantity:10,value:405824}]},
    lines:issueLines
  };
  write("documents/"+issueId,stockIssue);
  write("journals/"+issueId,stockIssue);
  write("inventory/balances/default/"+itemCode,{quantity:0,value:0,averageCost:0});
  write("inventory/movements/MOV-PURCHASE-ADD-UNPOST-01",{
    id:"MOV-PURCHASE-ADD-UNPOST-01",date:"2026-11-01",invoiceId,journalId:purchaseJournalId,
    itemCode,warehouseCode:"default",kind:"purchase",quantity:10,value:405824,unitCost:40582.4,createdAt:10
  });
  write("inventory/movements/MOV-STOCK-ISSUE-UNPOST-01",{
    id:"MOV-STOCK-ISSUE-UNPOST-01",date:"2026-11-20",stockIssueId:issueId,journalId:issueId,
    itemCode,warehouseCode:"default",kind:"sale",quantity:-10,value:-405824,unitCost:40582.4,createdAt:20
  });

  await assert.rejects(
    () => invoke("POST","",{action:"unpostJournal",id:purchaseJournalId,reason:"Unpost purchase addition before the later issue"}),
    /فك ترحيل قيود الصرف والاستهلاك المرتبطة أولًا/
  );
  assert.equal(read("journals/"+purchaseJournalId+"/status"),"posted");
  assert.equal(read("journals/"+issueId+"/status"),"posted");
  assert.equal(read("inventory/balances/default/"+itemCode+"/quantity"),0);
  assert.equal(read("inventory/movements/MOV-PURCHASE-ADD-UNPOST-01/cancelledByJournalUnpost"),null);

  const issueResult=await invoke("POST","",{action:"unpostJournal",id:issueId,reason:"Unpost stock issue first"});
  assert.equal(issueResult.unposted,true);
  const issueAudit=Object.values(read("audit")||{}).filter(row=>row&&String(row.documentId||"")===issueId).slice(-1)[0]||null;
  assert.equal(issueResult.stockEffects.length,1,"stock issue unpost should restore the item balance: "+JSON.stringify({result:issueResult,auditSourceType:issueAudit&&issueAudit.sourceType,auditSnapshot:issueAudit&&issueAudit.snapshot,stockMovement:read("inventory/movements/MOV-STOCK-ISSUE-UNPOST-01"),balance:read("inventory/balances/default/"+itemCode)}));
  assert.equal(read("inventory/balances/default/"+itemCode+"/quantity"),10);
  assert.equal(read("inventory/balances/default/"+itemCode+"/value"),405824);
  assert.equal(read("inventory/movements/MOV-STOCK-ISSUE-UNPOST-01/cancelledByJournalUnpost"),true);
  assert.equal(read("inventory/movements/MOV-STOCK-ISSUE-UNPOST-01/cancelledByJournalDeletion"),null);

  const purchaseResult=await invoke("POST","",{action:"unpostJournal",id:purchaseJournalId,reason:"Unpost purchase addition after the issue"});
  assert.equal(purchaseResult.unposted,true);
  assert.equal(read("inventory/balances/default/"+itemCode+"/quantity"),0);
  assert.equal(read("inventory/balances/default/"+itemCode+"/value"),0);
  assert.equal(read("inventory/movements/MOV-PURCHASE-ADD-UNPOST-01/cancelledByJournalUnpost"),true);
  assert.equal(read("inventory/movements/MOV-PURCHASE-ADD-UNPOST-01/cancelledByJournalDeletion"),null);
});

test("inventory reconciliation exposes unposted movements for mismatched stock without counting them as active", async () => {
  await invoke("GET","?resource=bootstrap");
  const baseline=await invoke("GET","?resource=inventoryReconciliation");
  const itemCode="ITEM-RECONCILIATION-CANCELLED-ADD";
  write("inventory/balances/default/"+itemCode,{quantity:12,value:1200,averageCost:100});
  write("documents/JRN-CANCELLED-ADD-RECON",{id:"JRN-CANCELLED-ADD-RECON",type:"journal",status:"pending_review",sourceType:"manual",number:"JRN-CANCELLED-ADD-RECON"});
  write("inventory/movements/MOV-CANCELLED-ADD-RECON",{
    id:"MOV-CANCELLED-ADD-RECON",date:"2026-11-19",journalId:"JRN-CANCELLED-ADD-RECON",
    unpostJournalId:"JRN-CANCELLED-ADD-RECON",itemCode,warehouseCode:"default",kind:"purchase",
    quantity:12,value:1200,unitCost:100,cancelledByJournalUnpost:true
  });
  const result=await invoke("GET","?resource=inventoryReconciliation");
  const row=result.report.items.find(item=>item.itemCode===itemCode);
  assert.ok(row,"the stored item must remain visible in the reconciliation report");
  assert.equal(row.inactiveMovementCount,1);
  assert.equal(row.inactiveMovementQuantity,12);
  assert.equal(row.inactiveMovementValue,1200);
  assert.equal(row.inactiveUnpostMovementCount,1);
  assert.equal(row.inactiveUnpostMovementValue,1200);
  assert.equal(row.inactiveMovementDetails[0].direction,"إضافة / وارد");
  assert.equal(row.inactiveMovementDetails[0].linkedJournalId,"JRN-CANCELLED-ADD-RECON");
  assert.equal(row.inactiveMovementDetails[0].movementJournalId,"JRN-CANCELLED-ADD-RECON");
  assert.equal(row.inactiveMovementDetails[0].linkedJournalStatus,"pending_review");
  assert.equal(row.inactiveMovementDetails[0].linkedJournalRecordFound,true);
  assert.equal(row.inactiveMovementDetails[0].linkedInvoiceStatus,"غير مرتبط / غير موجود");
  assert.equal(result.report.totals.activeMovementValue,baseline.report.totals.activeMovementValue,"cancelled movements must not be included in active totals");
  assert.equal(read("inventory/balances/default/"+itemCode+"/value"),1200,"the read-only report must not alter stored stock");
});

test("inventory reconciliation distinguishes the old unposted journal from a currently posted invoice and its new journal", async () => {
  await invoke("GET","?resource=bootstrap");
  const itemCode="ITEM-RECONCILIATION-OLD-INVOICE-JOURNAL";
  write("inventory/balances/default/"+itemCode,{quantity:5,value:500,averageCost:100});
  write("documents/PINV-OLD-01",{id:"PINV-OLD-01",type:"invoice",invoiceType:"purchase",number:"INV/M/2026/00140",status:"posted",journalId:"JRN-CURRENT-02",journalNumber:"PUR-NEW-02"});
  write("journals/JRN-CURRENT-02",{id:"JRN-CURRENT-02",number:"PUR-NEW-02",type:"journal",sourceType:"invoice",sourceId:"PINV-OLD-01",status:"posted",lines:[{accountCode:"1300",debit:500,credit:0}]});
  write("inventory/movements/MOV-OLD-INVOICE-01",{
    id:"MOV-OLD-INVOICE-01",date:"2026-11-30",itemCode,warehouseCode:"default",kind:"purchase",
    quantity:5,value:500,invoiceId:"PINV-OLD-01",journalId:"JRN-OLD-01",
    unpostJournalId:"JRN-OLD-01",cancelledByJournalUnpost:true
  });
  const result=await invoke("GET","?resource=inventoryReconciliation");
  const row=result.report.items.find(item=>item.itemCode===itemCode);
  assert.ok(row);
  const detail=row.inactiveMovementDetails[0];
  assert.equal(detail.movementJournalId,"JRN-OLD-01");
  assert.equal(detail.linkedJournalRecordFound,false);
  assert.equal(detail.linkedJournalStatus,"غير موجود بعد فك الترحيل");
  assert.equal(detail.linkedInvoiceStatus,"posted");
  assert.equal(detail.currentInvoiceJournalId,"JRN-CURRENT-02");
  assert.equal(detail.currentInvoiceJournalNumber,"PUR-NEW-02");
  assert.equal(detail.sameAsCurrentInvoiceJournal,false);
});

test("inventory reconciliation reports negative saved stock, movement differences and account 1300 mismatches without changing data", async () => {
  await invoke("GET","?resource=bootstrap");
  const currentBalances=read("inventory/balances")||{},currentMovements=read("inventory/movements")||{},currentJournals=read("journals")||{};
  const initialStoredValue=Object.values(currentBalances).reduce((sum,rows)=>sum+Object.values(rows||{}).reduce((part,stock)=>part+Number(stock&&stock.value||0),0),0);
  const initialMovementValue=Object.values(currentMovements).filter(movement=>movement&&!movement.cancelledByJournalDeletion&&!movement.cancelledByJournalUnpost&&!movement.reversedByJournalId&&!movement.cancelledAt&&!movement.deletedAt).reduce((sum,movement)=>sum+Number(movement.value||0),0);
  const initialLedgerValue=Object.values(currentJournals).filter(journal=>journal&&journal.status==="posted").reduce((sum,journal)=>sum+(journal.lines||[]).filter(line=>String(line.accountCode)==="1300").reduce((part,line)=>part+Number(line.debit||0)-Number(line.credit||0),0),0);
  const itemCode="ITEM-RECONCILIATION-NEGATIVE-405824";
  write("inventory/balances/default/"+itemCode,{quantity:-10,value:-405824,averageCost:40582.4});
  write("journals/RECONCILIATION-POSTED-JOURNAL",{
    id:"RECONCILIATION-POSTED-JOURNAL",type:"journal",status:"posted",date:"2026-11-20",
    lines:[{accountCode:"6100",debit:100,credit:0},{accountCode:"281",debit:0,credit:100}]
  });
  write("inventory/movements/MOV-RECONCILIATION-UNLINKED",{
    id:"MOV-RECONCILIATION-UNLINKED",date:"2026-11-20",journalId:"RECONCILIATION-POSTED-JOURNAL",
    itemCode,warehouseCode:"default",kind:"purchase",quantity:1,value:100
  });
  const result=await invoke("GET","?resource=inventoryReconciliation");
  assert.equal(result.report.totals.storedValue,Math.round((initialStoredValue-405824)*100)/100);
  assert.equal(result.report.totals.account1300Net,Math.round(initialLedgerValue*100)/100);
  assert.equal(result.report.totals.storedMinusMovements,Math.round((initialStoredValue-405824-initialMovementValue-100)*100)/100);
  assert.ok(result.report.issues.some(row=>row.code==="negative_item_balances"));
  assert.ok(result.report.issues.some(row=>row.code==="inventory_control_mismatch"));
  assert.ok(result.report.journalChecks.some(row=>row.journalId==="RECONCILIATION-POSTED-JOURNAL"&&row.issues.includes("movement_value_differs_from_account_1300")));
  assert.equal(read("inventory/balances/default/"+itemCode+"/value"),-405824,"the audit endpoint must not alter saved stock");
});


test("manual journal lines on bank account 1120 default to BDE-EGP analytical bank",async()=>{
 await invoke("GET","?resource=bootstrap");
 const result=await invoke("POST","",{
  action:"submitJournal",date:"2027-01-20",description:"Default EGP bank analytic test",
  lines:[
   {accountCode:"1120",debit:125,credit:0,description:"إيداع بالبنك"},
   {accountCode:"1110",debit:0,credit:125,description:"تحويل من الخزينة"}
  ]
 });
 assert.equal(result.status,"pending_review",JSON.stringify(result));
 const journal=read("documents/"+result.id);
 const bankLine=journal.lines.find(line=>line.accountCode==="1120");
 assert.equal(bankLine.partyType,"bankAccount");
 assert.equal(bankLine.partyId,"BDE-EGP");
 assert.equal(bankLine.partyName,"بنك تنمية الصادرات المصري — جنيه مصري");
});

test("additional bank analytic accounts can be added under bank control account 1120",async()=>{
 await invoke("GET","?resource=bootstrap");
 const result=await invoke("POST","",{
  action:"saveMaster",kind:"bankAccounts",
  item:{code:"BDE-USD-SECOND",name:"حساب بنك دولار إضافي",accountCode:"1120",currency:"USD",accountNumber:"987654321",iban:"EG00BDEUSD987654321",bankName:"بنك تنمية الصادرات",active:true}
 });
 assert.equal(result.success,true);
 assert.equal(read("bankAccounts/BDE-USD-SECOND").accountCode,"1120");
 assert.equal(read("bankAccounts/BDE-USD-SECOND").currency,"USD");
 assert.equal(read("bankAccounts/BDE-USD-SECOND").accountNumber,"987654321");
 assert.equal(read("bankAccounts/BDE-USD-SECOND").iban,"EG00BDEUSD987654321");
});



test("manual and bank-import cheque clearing links settlement journals to the original cheque issue", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/1130",{code:"1130",name:"شيكات واردة تحت التحصيل",type:"asset",nature:"debit",parentCode:"11",active:true});
  write("chartOfAccounts/2140",{code:"2140",name:"شيكات صادرة لم تقدم للبنك",type:"liability",nature:"credit",parentCode:"21",active:true});

  const vendorId="VENDOR-CHEQUE-CLEAR-001";
  const customerId="CUSTOMER-CHEQUE-CLEAR-001";
  write("vendors/"+vendorId,{code:vendorId,name:"Cheque Test Supplier",partyType:"vendor",active:true});
  write("parties/"+vendorId,{code:vendorId,name:"Cheque Test Supplier",partyType:"vendor",active:true});
  write("clients/"+customerId,{code:customerId,name:"Cheque Test Customer",active:true});
  write("parties/"+customerId,{code:customerId,name:"Cheque Test Customer",partyType:"customer",active:true});

  const outgoingSourceId="JRN-CHEQUE-OUT-SOURCE-001";
  const outgoingCheck="CHQ-OUT-CLEAR-001";
  const outgoingSource={
    id:outgoingSourceId,type:"journal",number:"JRN-OUT-001",date:"2026-11-20",
    description:"Supplier cheque issuance",checkNumber:outgoingCheck,status:"posted",
    lines:[
      {accountCode:"281",debit:250,credit:0,partyType:"vendor",partyId:vendorId,partyName:"Cheque Test Supplier",description:"Supplier payable"},
      {accountCode:"2140",debit:0,credit:250,checkNumber:outgoingCheck,description:"Issued cheque"}
    ],
    createdAt:Date.now(),postedAt:Date.now()
  };
  write("journals/"+outgoingSourceId,outgoingSource);
  write("documents/"+outgoingSourceId,outgoingSource);

  const outgoingSettlement=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-21",description:"Cheque cleared by bank",
    checkNumber:outgoingCheck,
    lines:[
      {accountCode:"281",debit:250,credit:0,partyType:"vendor",partyId:vendorId,partyName:"Cheque Test Supplier",description:"Bank settlement against supplier"},
      {accountCode:"1120",debit:0,credit:250,description:"Cheque cleared"}
    ]
  });
  assert.equal(outgoingSettlement.status,"pending_review");
  const outgoingDraft=read("documents/"+outgoingSettlement.id);
  const outgoingClearingLine=outgoingDraft.lines.find(line=>line.accountCode==="2140");
  assert.ok(outgoingClearingLine,"the matched supplier line is automatically moved to outgoing cheques");
  assert.equal(outgoingClearingLine.debit,250);
  assert.equal(outgoingClearingLine.partyId||"","");
  assert.equal(outgoingDraft.chequeSettlement.sourceJournalId,outgoingSourceId);
  assert.equal(outgoingDraft.chequeSettlement.sourceJournalNumber,"JRN-OUT-001");
  assert.equal(outgoingDraft.chequeSettlement.checkNumber,outgoingCheck);
  assert.ok(outgoingClearingLine.description.includes("JRN-OUT-001"));

  const outgoingApproved=await invoke("POST","",{action:"review",id:outgoingSettlement.id,decision:"approve",reason:"Approve supplier cheque clearing"});
  assert.equal(outgoingApproved.status,"posted");
  const outgoingJournal=read("journals/"+outgoingApproved.journalId);
  assert.ok(outgoingJournal.lines.some(line=>line.accountCode==="2140"&&line.debit===250));
  assert.ok(outgoingJournal.lines.some(line=>line.accountCode==="1120"&&line.credit===250));
  assert.equal(read("journals/"+outgoingSourceId+"/chequeSettlementLinks/"+outgoingApproved.journalId).settlementJournalId,outgoingApproved.journalId);
  assert.equal(read("documents/"+outgoingSourceId+"/chequeSettlementLinks/"+outgoingApproved.journalId).checkNumber,outgoingCheck);
  assert.equal(read("ledger/2140/2026-11/"+outgoingApproved.journalId+"_1").linkedChequeJournalId,outgoingSourceId);

  const closedLookup=await invoke("POST","",{action:"lookupChequeMatch",checkNumber:outgoingCheck,direction:"out",amount:250});
  assert.equal(closedLookup.match.status,"already_settled","a posted clearing journal closes the original check balance");
  await assert.rejects(()=>invoke("POST","",{
    action:"submitJournal",date:"2026-11-22",description:"Duplicate payment of an already cleared cheque",
    checkNumber:outgoingCheck,
    lines:[
      {accountCode:"281",debit:250,credit:0,partyType:"vendor",partyId:vendorId,partyName:"Cheque Test Supplier"},
      {accountCode:"1120",debit:0,credit:250}
    ]
  }),/موجود لكنه مغلق بالفعل/);

  const incomingSourceId="JRN-CHEQUE-IN-SOURCE-001";
  const incomingCheck="CHQ-IN-CLEAR-001";
  const incomingSource={
    id:incomingSourceId,type:"journal",number:"JRN-IN-001",date:"2026-11-22",
    description:"Customer cheque received",checkNumber:incomingCheck,status:"posted",
    lines:[
      {accountCode:"1130",debit:450,credit:0,checkNumber:incomingCheck,description:"Incoming cheque"},
      {accountCode:"1210",debit:0,credit:450,partyType:"customer",partyId:customerId,partyName:"Cheque Test Customer",description:"Customer receivable"}
    ],
    createdAt:Date.now(),postedAt:Date.now()
  };
  write("journals/"+incomingSourceId,incomingSource);
  write("documents/"+incomingSourceId,incomingSource);
  const incomingSettlement=await invoke("POST","",{
    action:"submitJournal",date:"2026-11-23",description:"Customer cheque collected by bank",
    checkNumber:incomingCheck,
    lines:[
      {accountCode:"1120",debit:450,credit:0,description:"Bank deposit"},
      {accountCode:"1210",debit:0,credit:450,partyType:"customer",partyId:customerId,partyName:"Cheque Test Customer",description:"Customer collection"}
    ]
  });
  assert.equal(incomingSettlement.status,"pending_review");
  const incomingDraft=read("documents/"+incomingSettlement.id);
  assert.ok(incomingDraft.lines.some(line=>line.accountCode==="1130"&&line.credit===450));
  assert.ok(incomingDraft.lines.some(line=>line.accountCode==="1120"&&line.debit===450));
  assert.equal(incomingDraft.chequeSettlement.sourceJournalId,incomingSourceId);
  const incomingApproved=await invoke("POST","",{action:"review",id:incomingSettlement.id,decision:"approve",reason:"Approve incoming cheque collection"});
  assert.equal(incomingApproved.status,"posted");
  const incomingJournal=read("journals/"+incomingApproved.journalId);
  assert.ok(incomingJournal.lines.some(line=>line.accountCode==="1130"&&line.credit===450));
  assert.equal(read("journals/"+incomingSourceId+"/chequeSettlementLinks/"+incomingApproved.journalId).checkNumber,incomingCheck);
});

test("one manual bank journal settles several cheques using each original cheque account", async () => {
  await invoke("GET","?resource=bootstrap");
  const chequeAccounts=[
    {code:"2195",name:"حساب شيكات موردين بالدولار",type:"liability",nature:"credit",parentCode:"21",active:true},
    {code:"2185",name:"حساب شيكات موردين بالجنيه",type:"liability",nature:"credit",parentCode:"21",active:true},
    {code:"1195",name:"شيكات عملاء فرع أول",type:"asset",nature:"debit",parentCode:"11",active:true},
    {code:"1185",name:"شيكات عملاء فرع ثان",type:"asset",nature:"debit",parentCode:"11",active:true}
  ];
  for(const account of chequeAccounts)write("chartOfAccounts/"+account.code,account);
  const vendorId="VENDOR-MULTI-CHEQUE-001",customerId="CUSTOMER-MULTI-CHEQUE-001";
  write("vendors/"+vendorId,{code:vendorId,name:"Multi Cheque Supplier",partyType:"vendor",active:true});
  write("parties/"+vendorId,{code:vendorId,name:"Multi Cheque Supplier",partyType:"vendor",active:true});
  write("clients/"+customerId,{code:customerId,name:"Multi Cheque Customer",partyType:"customer",active:true});
  write("parties/"+customerId,{code:customerId,name:"Multi Cheque Customer",partyType:"customer",active:true});
  const chequeRows=[
    {checkNumber:"CHQ-MULTI-OUT-250",direction:"out",amount:250,accountCode:"2195",partyAccountCode:"281",partyType:"vendor",partyId:vendorId},
    {checkNumber:"CHQ-MULTI-OUT-150",direction:"out",amount:150,accountCode:"2185",partyAccountCode:"281",partyType:"vendor",partyId:vendorId},
    {checkNumber:"CHQ-MULTI-IN-450",direction:"in",amount:450,accountCode:"1195",partyAccountCode:"1210",partyType:"customer",partyId:customerId},
    {checkNumber:"CHQ-MULTI-IN-350",direction:"in",amount:350,accountCode:"1185",partyAccountCode:"1210",partyType:"customer",partyId:customerId}
  ];
  for(let index=0;index<chequeRows.length;index++){
    const row=chequeRows[index],sourceId="JRN-MULTI-CHEQUE-SOURCE-"+(index+1);
    const partyLine=row.direction==="out"?{accountCode:"281",debit:row.amount,credit:0,partyType:"vendor",partyId:vendorId,partyName:"Multi Cheque Supplier",description:"Supplier balance"}:{accountCode:"1210",debit:0,credit:row.amount,partyType:"customer",partyId:customerId,partyName:"Multi Cheque Customer",description:"Customer balance"};
    const clearingLine={accountCode:row.accountCode,debit:row.direction==="in"?row.amount:0,credit:row.direction==="out"?row.amount:0,checkNumber:row.checkNumber,description:"Cheque issued or received"};
    const source={id:sourceId,type:"journal",number:"JRN-MULTI-SRC-"+(index+1),date:"2026-11-27",description:"Original cheque "+row.checkNumber,checkNumber:row.checkNumber,status:"posted",lines:row.direction==="out"?[partyLine,clearingLine]:[clearingLine,partyLine],createdAt:Date.now(),postedAt:Date.now()};
    write("journals/"+sourceId,source);write("documents/"+sourceId,source);row.sourceJournalId=sourceId;
  }
  const lines=[];
  for(const row of chequeRows){
    lines.push({accountCode:"1120",debit:row.direction==="in"?row.amount:0,credit:row.direction==="out"?row.amount:0,checkNumber:row.checkNumber,description:"حركة بنك للشيك "+row.checkNumber});
    if(row.direction==="out")lines.push({accountCode:"281",debit:row.amount,credit:0,partyType:"vendor",partyId:vendorId,partyName:"Multi Cheque Supplier",description:"سداد مورد"});
    else lines.push({accountCode:"1210",debit:0,credit:row.amount,partyType:"customer",partyId:customerId,partyName:"Multi Cheque Customer",description:"تحصيل عميل"});
  }
  const submitted=await invoke("POST","",{action:"submitJournal",date:"2026-11-28",description:"Multiple bank cheque settlement",lines});
  assert.equal(submitted.status,"pending_review",JSON.stringify(submitted));
  const draft=read("documents/"+submitted.id);
  assert.equal(draft.chequeSettlements.length,4);
  assert.equal(draft.chequeMatch.status,"multiple");
  for(const row of chequeRows){
    const bankLine=draft.lines.find(line=>line.accountCode==="1120"&&line.checkNumber===row.checkNumber);
    assert.ok(bankLine&&bankLine.linkedChequeJournalId===row.sourceJournalId,"bank line must link to its original cheque journal");
    const clearingLine=draft.lines.find(line=>line.accountCode===row.accountCode&&line.checkNumber===row.checkNumber);
    assert.ok(clearingLine&&clearingLine.linkedChequeJournalId===row.sourceJournalId,"counterpart must use the exact cheque account from the source journal");
    assert.equal(clearingLine.debit,row.direction==="out"?row.amount:0);
    assert.equal(clearingLine.credit,row.direction==="in"?row.amount:0);
  }
  const approved=await invoke("POST","",{action:"review",id:submitted.id,decision:"approve",reason:"Approve multiple cheque account settlement"});
  assert.equal(approved.status,"posted");
  const posted=read("journals/"+approved.journalId);
  assert.equal(posted.chequeSettlements.length,4);
  for(const row of chequeRows){
    const link=read("journals/"+row.sourceJournalId+"/chequeSettlementLinks/"+approved.journalId);
    assert.equal(link.checkNumber,row.checkNumber);
    assert.equal(link.amount,row.amount);
    assert.equal(link.accountCode,row.accountCode);
    assert.equal(link.sourceJournalId,row.sourceJournalId);
  }
});

test("bank Excel import automatically proposes cheque clearing and creates a linked posted journal", async () => {
  await invoke("GET","?resource=bootstrap");
  write("chartOfAccounts/1130",{code:"1130",name:"شيكات واردة تحت التحصيل",type:"asset",nature:"debit",parentCode:"11",active:true});
  write("chartOfAccounts/2140",{code:"2140",name:"شيكات صادرة لم تقدم للبنك",type:"liability",nature:"credit",parentCode:"21",active:true});
  const vendorId="VENDOR-CHEQUE-IMPORT-001";
  write("vendors/"+vendorId,{code:vendorId,name:"Bank Import Supplier",partyType:"vendor",active:true});
  write("parties/"+vendorId,{code:vendorId,name:"Bank Import Supplier",partyType:"vendor",active:true});
  const sourceId="JRN-CHEQUE-IMPORT-SOURCE-001";
  const checkNumber="CHQ-BANK-IMPORT-001";
  const source={
    id:sourceId,type:"journal",number:"JRN-BANK-ISSUE-001",date:"2026-11-24",
    description:"Supplier cheque issued",checkNumber,status:"posted",
    lines:[
      {accountCode:"281",debit:320,credit:0,partyType:"vendor",partyId:vendorId,partyName:"Bank Import Supplier"},
      {accountCode:"2140",debit:0,credit:320,checkNumber,description:"Outgoing cheque"}
    ],
    createdAt:Date.now(),postedAt:Date.now()
  };
  write("journals/"+sourceId,source);
  write("documents/"+sourceId,source);

  const staged=await invoke("POST","",{
    action:"prepareBankImport",bankAccountCode:"1120",fileName:"bank-cheque-clearing.xlsx",
    rows:[{date:"2026-11-25",amount:320,direction:"out",description:"Cheque payment to supplier",reference:"CHQ-IMPORT-REF-001",checkNumber}]
  });
  assert.equal(staged.rows,1);
  const bankDoc=Object.values(read("documents")||{}).find(doc=>doc&&doc.importId===staged.importId);
  assert.ok(bankDoc);
  assert.equal(bankDoc.checkNumber,checkNumber);
  assert.equal(bankDoc.chequeMatch.status,"matched");
  assert.equal(bankDoc.offsetAccountCode,"2140","matched outgoing cheque must use the cheque liability account, not the supplier account");
  assert.equal(bankDoc.partyId||"","");

  const sent=await invoke("POST","",{action:"sendBankImportForReview",importId:staged.importId});
  assert.equal(sent.status,"submitted_for_review");
  const approved=await invoke("POST","",{action:"review",id:bankDoc.id,decision:"approve",reason:"Approve imported cheque bank line"});
  assert.equal(approved.status,"posted");
  const bankJournal=read("journals/"+approved.journalId);
  assert.ok(bankJournal.lines.some(line=>line.accountCode==="2140"&&line.debit===320));
  assert.ok(bankJournal.lines.some(line=>line.accountCode==="1120"&&line.credit===320));
  assert.equal(bankJournal.chequeSettlement.sourceJournalId,sourceId);
  assert.equal(read("journals/"+sourceId+"/chequeSettlementLinks/"+approved.journalId).bankDocumentId,bankDoc.id);
});
