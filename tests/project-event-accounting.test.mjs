import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function harness(){
 const database={
  chartOfAccounts:Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map(account=>[account.code,{...account,active:true}])),
  costCenters:{},items:{"ITEM-01":{code:"ITEM-01",name:"Test item",active:true}},warehouses:{MAIN:{code:"MAIN",name:"Main warehouse",active:true}},
  inventory:{balances:{MAIN:{"ITEM-01":{quantity:10,value:1000,averageCost:100}}},movements:{}},
  documents:{},reviewQueue:{},journals:{},periods:{},ledger:{},partyLedger:{},costLedger:{},sourceLocks:{},settings:{},parties:{"CUSTOMER-01":{code:"CUSTOMER-01",partyType:"customer",name:"Customer One"}},taxCodes:{"VAT-OUT-14":{code:"VAT-OUT-14",taxType:"vat_output",rate:14,active:true,effectiveFrom:"2017-07-01"},"VAT-OUT-00":{code:"VAT-OUT-00",taxType:"vat_output",rate:0,active:true,effectiveFrom:"2017-07-01"},"VAT-IN-14":{code:"VAT-IN-14",taxType:"vat_input",rate:14,active:true,effectiveFrom:"2017-07-01"}}
 };
 const root={
  projects:{"PRJ-01":{code:"PRJ-01",name:"Project Alpha",vendorCodes:["VENDOR-01"],clientCodes:["CUSTOMER-01"],events:{}}},
  clients:{"CUSTOMER-01":{code:"CUSTOMER-01",name:"Customer One"}},
  vendors:{"VENDOR-01":{code:"VENDOR-01",name:"Vendor One"}}
 };
 const parts=path=>String(path||"").split("/").filter(Boolean);
 const readFrom=(source,path)=>parts(path).reduce((value,key)=>value&&Object.prototype.hasOwnProperty.call(value,key)?value[key]:null,source);
 const writeTo=(source,path,value)=>{
  const keys=parts(path);if(!keys.length)return;
  const last=keys.pop();let parent=source;
  for(const key of keys){if(!parent[key]||typeof parent[key]!=="object")parent[key]={};parent=parent[key];}
  if(value===null)delete parent[last];else parent[last]=value;
 };
 const adminRead=async path=>readFrom(database,path);
 const adminPatch=async updates=>{for(const [path,value] of Object.entries(updates||{}))writeTo(database,path,value);return true;};
 const adminReadRoot=async path=>readFrom(root,path);
 const adminPatchRoot=async updates=>{for(const [path,value] of Object.entries(updates||{})){if(String(path).startsWith("financial/"))writeTo(database,String(path).slice("financial/".length),value);else writeTo(root,path,value);}return true;};
 const adminPatchRootAt=async(path,updates)=>{for(const [key,value] of Object.entries(updates||{}))writeTo(root,String(path)+"/"+key,value);return true;};
 const adminPutRoot=async(path,value)=>{writeTo(root,path,value);return true;};
 const profile={uid:"project-event-admin",role:"admin",status:"active",fullName:"Project Event Test"};
 const claims={sub:profile.uid};
 const invoke=body=>handleFinancialRequest({
  request:{method:"POST"},url:new URL("https://example.test/finance"),body,claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch,adminReadRoot,adminPatchRoot,adminPatchRootAt,adminPutRoot
 });
 return {database,root,read:path=>readFrom(database,path),readRoot:path=>readFrom(root,path),write:(path,value)=>writeTo(database,path,value),invoke};
}

test("a customer invoice recorded on the project timeline posts to sales revenue 4100 and warns about the missing COGS",async()=>{
 const h=harness();
 const result=await h.invoke({action:"submitProjectEvent",projectCode:"PRJ-01",event:{actionCode:"customer_invoice",actionName:"Customer invoice",partyType:"client",partyCode:"CUSTOMER-01",date:"2026-12-06",amount:1140,netTotal:1000,taxAmount:140,currency:"EGP",status:"open"}});
 assert.equal(result.success,true);
 const journal=h.read("documents/"+result.journalId);
 assert.equal(journal.lines.find(line=>line.accountCode==="1210").debit,1140);
 assert.equal(journal.lines.find(line=>line.accountCode==="4100").credit,1000);
 assert.equal(journal.lines.find(line=>line.accountCode==="4200"),undefined);
 assert.equal(journal.lines.find(line=>line.accountCode==="2110").credit,140);
 assert.ok(Array.isArray(journal.warnings)&&journal.warnings.some(text=>text.includes("تكلفة بضاعة مباعة")));
 const event=h.readRoot("projects/PRJ-01/events")[result.id];
 assert.ok(Array.isArray(event.warnings)&&event.warnings.some(text=>text.includes("تكلفة بضاعة مباعة")));
});


test("a supplier invoice marked as goods keeps the 6100 posting but records a warning pointing to the invoices screen",async()=>{
 const h=harness();
 const result=await h.invoke({action:"submitProjectEvent",projectCode:"PRJ-01",event:{actionCode:"supplier_invoice",actionName:"Supplier invoice",partyType:"vendor",partyCode:"VENDOR-01",date:"2026-12-06",amount:1140,netTotal:1000,taxAmount:140,isGoods:true,currency:"EGP",status:"open"}});
 const event=h.readRoot("projects/PRJ-01/events")[result.id];
 assert.equal(event.isGoods,true);
 assert.ok(Array.isArray(event.warnings)&&event.warnings.some(text=>text.includes("1300")));
 const journal=h.read("documents/"+result.journalId);
 assert.equal(journal.lines.find(line=>line.accountCode==="6100").debit,1000);
});

test("a supplier invoice marked as a service records no goods warning",async()=>{
 const h=harness();
 const result=await h.invoke({action:"submitProjectEvent",projectCode:"PRJ-01",event:{actionCode:"supplier_invoice",actionName:"Supplier service invoice",partyType:"vendor",partyCode:"VENDOR-01",date:"2026-12-06",amount:1140,netTotal:1000,taxAmount:140,isGoods:false,currency:"EGP",status:"open"}});
 const event=h.readRoot("projects/PRJ-01/events")[result.id];
 assert.equal(event.isGoods,false);
 assert.ok(!Array.isArray(event.warnings)||!event.warnings.some(text=>text.includes("1300")));
});

test("direct COGS approval works when account 5100 uses a cost account type",async()=>{
 const h=harness();
 h.write("chartOfAccounts/5100/type","cost");
 const initialBalance=JSON.parse(JSON.stringify(h.read("inventory/balances/MAIN/ITEM-01")));
 const submitted=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-06",number:"S-DIRECT-COGS-COST-TYPE-01",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Direct costed sale",kind:"stock",itemCode:"ITEM-01",quantity:2,unitPrice:200,warehouseCode:"MAIN"}]});
 const original=h.read("documents/"+submitted.id);
 const updated=await h.invoke({
  action:"updateReviewInvoice",id:submitted.id,
  invoice:{invoiceType:"sales",date:original.date,number:original.number,partyId:original.partyId,partyName:original.partyName,currency:"EGP",taxRate:14,taxAmount:"",discount:0,projectCode:"",journalLineOverrides:{"invoiceLine:0":{accountCode:"5100"}}},
  lines:original.lines
 });
 assert.equal(updated.status,"pending_review");
 const reviewedDocument=h.read("documents/"+submitted.id);
 assert.equal(reviewedDocument.lines[0].kind,"service");
 assert.equal(reviewedDocument.lines[0].incomeAccountCode,"5100");
 assert.equal(reviewedDocument.lines[0].directCostOfSales,true);
 const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 assert.equal(approved.status,"posted");
 const salesJournal=h.read("journals/"+approved.journalId);
 assert.ok(salesJournal.lines.some(line=>line.accountCode==="5100"&&line.credit===400));
 assert.equal(salesJournal.lines.some(line=>line.accountCode==="1300"),false);
 assert.equal(h.read("documents/"+submitted.id+"/cogsJournalId")||"","");
 assert.deepEqual(h.read("inventory/balances/MAIN/ITEM-01"),initialBalance);
 assert.equal(Object.keys(h.database.inventory.movements||{}).length,0);
});

test("a sales invoice COGS with no supplier link records a warning on the cost journal and the invoice",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-06",number:"S-100",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Sold unit",kind:"stock",itemCode:"ITEM-01",quantity:2,unitPrice:200,warehouseCode:"MAIN"}]});
 assert.equal(submitted.status,"pending_review");
 await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 const cogsId=h.read("documents/"+submitted.id+"/cogsJournalId");
 assert.ok(cogsId,"the COGS journal is created on approval");
 const cogs=h.read("journals/"+cogsId);
 assert.equal(cogs.lines.find(line=>line.accountCode==="5100").debit,200);
 assert.ok(Array.isArray(cogs.warnings)&&cogs.warnings.some(text=>text.includes("بدون ربط بمورد")));
 const invoiceWarnings=h.read("documents/"+submitted.id+"/warnings")||[];
 assert.ok(invoiceWarnings.some(text=>text.includes("بدون ربط بمورد")));
});

test("a sales invoice line changed to direct COGS posts without inventory or a separate COGS journal",async()=>{
 const h=harness();
 const initialBalance=JSON.parse(JSON.stringify(h.read("inventory/balances/MAIN/ITEM-01")));
 const submitted=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-06",number:"S-DIRECT-COGS-01",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Direct costed sale",kind:"stock",itemCode:"ITEM-01",quantity:2,unitPrice:200,warehouseCode:"MAIN"}]});
 assert.equal(submitted.status,"pending_review");
 const original=h.read("documents/"+submitted.id);
 const updated=await h.invoke({
  action:"updateReviewInvoice",id:submitted.id,
  invoice:{invoiceType:"sales",date:original.date,number:original.number,partyId:original.partyId,partyName:original.partyName,currency:"EGP",taxRate:14,taxAmount:"",discount:0,projectCode:"",journalLineOverrides:{"invoiceLine:0":{accountCode:"5100"}}},
  lines:original.lines
 });
 assert.equal(updated.status,"pending_review");
 const reviewedDocument=h.read("documents/"+submitted.id);
 assert.equal(reviewedDocument.lines[0].kind,"service","direct COGS routing must detach this line from stock handling");
 assert.equal(reviewedDocument.lines[0].incomeAccountCode,"5100");
 assert.equal(reviewedDocument.lines[0].directCostOfSales,true);
 const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 assert.equal(approved.status,"posted");
 const postedDocument=h.read("documents/"+submitted.id);
 const salesJournal=h.read("journals/"+approved.journalId);
 assert.ok(salesJournal.lines.some(line=>line.accountCode==="5100"&&line.credit===400),"the invoice line posts directly to the selected COGS account");
 assert.equal(salesJournal.lines.some(line=>line.accountCode==="1300"),false,"direct COGS posting must not touch inventory account 1300");
 assert.equal(postedDocument.cogsJournalId||"","");
 assert.deepEqual(h.read("inventory/balances/MAIN/ITEM-01"),initialBalance,"stock quantity and value remain unchanged");
 assert.equal(Object.keys(h.database.inventory.movements||{}).length,0,"no inventory movement is written");
 assert.equal(Object.values(h.database.journals).some(journal=>journal&&journal.sourceType==="salesInvoiceCogs"&&journal.sourceId===submitted.id),false);
});

test("a sales invoice COGS that resolves to a project vendor records no supplier warning",async()=>{
 const h=harness();
 h.write("documents/PUR-77",{id:"PUR-77",type:"invoice",invoiceType:"purchase",status:"posted",partyId:"VENDOR-01",partyName:"Vendor One",number:"P-77",date:"2026-11-01",journalId:"PUR-JRN-77",lines:[{kind:"stock",itemCode:"ITEM-01",quantity:5,unitPrice:90}]});
 const submitted=await h.invoke({action:"submitInvoice",type:"sales",projectCode:"PRJ-01",date:"2026-12-06",number:"S-101",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Sold unit",kind:"stock",itemCode:"ITEM-01",quantity:2,unitPrice:200,warehouseCode:"MAIN"}]});
 await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 const cogs=h.read("journals/"+h.read("documents/"+submitted.id+"/cogsJournalId"));
 assert.ok(!Array.isArray(cogs.warnings)||!cogs.warnings.some(text=>text.includes("بدون ربط بمورد")));
});

test("a zero rated VAT code is accepted and posts no output VAT line",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-06",number:"S-200",partyId:"CUSTOMER-01",currency:"EGP",taxCode:"VAT-OUT-00",lines:[{description:"Zero rated sale",kind:"stock",itemCode:"ITEM-01",quantity:1,unitPrice:100,warehouseCode:"MAIN"}]});
 assert.deepEqual(submitted.errors,[]);
 assert.equal(submitted.totals.vat,0);
 assert.equal(h.read("documents/"+submitted.id).taxCode,"VAT-OUT-00");
 assert.equal(h.read("documents/"+submitted.id).taxRate,0);
 await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 const journal=Object.values(h.database.journals).find(row=>row.sourceId===submitted.id&&row.sourceType==="invoice");
 assert.ok(journal,"the sales journal is posted");
 assert.equal(journal.lines.find(line=>line.accountCode==="2110"),undefined);
});

test("a VAT code of the wrong type is rejected",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-06",number:"S-201",partyId:"CUSTOMER-01",currency:"EGP",taxCode:"VAT-IN-14",lines:[{description:"Wrong code",kind:"stock",itemCode:"ITEM-01",quantity:1,unitPrice:100,warehouseCode:"MAIN"}]});
 assert.ok(submitted.errors.some(text=>text.includes("لا يطابق نوع الفاتورة")));
});

test("invoice numbers are allocated per type and year and a typed number is kept",async()=>{
 const h=harness();
 const first=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-06",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Sale one",kind:"stock",itemCode:"ITEM-01",quantity:1,unitPrice:100,warehouseCode:"MAIN"}]});
 assert.equal(h.read("documents/"+first.id).number,"S-2026-0001");
 const second=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-07",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Sale two",kind:"stock",itemCode:"ITEM-01",quantity:1,unitPrice:100,warehouseCode:"MAIN"}]});
 assert.equal(h.read("documents/"+second.id).number,"S-2026-0002");
 const typed=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-08",number:"S-2026-0045",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"Typed number",kind:"stock",itemCode:"ITEM-01",quantity:1,unitPrice:100,warehouseCode:"MAIN"}]});
 assert.equal(h.read("documents/"+typed.id).number,"S-2026-0045","a typed number is kept");
 const after=await h.invoke({action:"submitInvoice",type:"sales",date:"2026-12-09",partyId:"CUSTOMER-01",currency:"EGP",lines:[{description:"After typed",kind:"stock",itemCode:"ITEM-01",quantity:1,unitPrice:100,warehouseCode:"MAIN"}]});
 assert.equal(h.read("documents/"+after.id).number,"S-2026-0046","the counter follows a higher typed number");
});


test("project supplier-payment review notifications use fields accepted by the notification rule",async()=>{
 const h=harness();
 h.root.users={"reviewer-01":{uid:"reviewer-01",status:"active",role:"user",fullName:"Finance Reviewer"}};
 const result=await h.invoke({action:"submitProjectEvent",projectCode:"PRJ-01",event:{actionCode:"supplier_payment",actionName:"سداد للمورد",partyType:"vendor",partyCode:"VENDOR-01",date:"2026-12-29",amount:481,settledAmount:481,currency:"EGP",paymentMethod:"cash",status:"open"}});
 assert.equal(result.success,true);
 const notifications=Object.values(h.readRoot("cashCustodyNotifications/reviewer-01")||{});
 const notification=notifications.find(item=>item&&item.type==="financialReviewRequired");
 assert.ok(notification,"the project event creates a review notification");
 assert.equal(notification.title,"حدث مشروع بانتظار المراجعة");
 assert.equal(notification.documentId,result.journalId);
 assert.equal(notification.invoiceId,result.journalId);
 assert.equal(Object.hasOwn(notification,"assignmentId"),false,"project-event notifications do not have assignmentId");
 assert.equal(notification.read,false);
 assert.match(notification.description,/481\.00 EGP/);
});
