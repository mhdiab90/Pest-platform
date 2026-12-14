import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function harness(){
 const database={
  chartOfAccounts:Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map(account=>[account.code,{...account,active:true}])),
  costCenters:{},items:{"ITEM-01":{code:"ITEM-01",name:"Test item",active:true}},warehouses:{MAIN:{code:"MAIN",name:"Main warehouse",active:true}},
  inventory:{balances:{MAIN:{"ITEM-01":{quantity:10,value:1000,averageCost:100}}},movements:{}},
  documents:{},reviewQueue:{},journals:{},periods:{},ledger:{},partyLedger:{},costLedger:{},sourceLocks:{},settings:{}
 };
 const root={projects:{"PRJ-01":{code:"PRJ-01",name:"Project Alpha",vendorCodes:["VENDOR-01"],clientCodes:["CUSTOMER-01"],events:{}}}};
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
 const profile={uid:"stock-issue-admin",role:"admin",status:"active",fullName:"Stock Issue Test"};
 const claims={sub:profile.uid};
 const invoke=body=>handleFinancialRequest({
  request:{method:"POST"},url:new URL("https://example.test/finance"),body,claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch,adminReadRoot,adminPatchRoot,adminPatchRootAt,adminPutRoot
 });
 const invokeGet=id=>handleFinancialRequest({request:{method:"GET"},url:new URL("https://example.test/finance?resource=document&id="+encodeURIComponent(id)),claims,profile,env:{},hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch,adminReadRoot,adminPatchRoot,adminPatchRootAt,adminPutRoot});
 return {database,root,read:path=>readFrom(database,path),readRoot:path=>readFrom(root,path),write:(path,value)=>writeTo(database,path,value),invoke,invokeGet};
}

test("saved stock issue drafts return the full journal for immediate editor opening",async()=>{
 const h=harness();
 const saved=await h.invoke({action:"submitStockIssue",scope:"internal",saveAsDraft:true,date:"2026-12-06",description:"Draft for immediate edit",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 assert.equal(saved.status,"draft");
 assert.equal(saved.item.id,saved.id);
 assert.equal(saved.item.type,"journal");
 assert.equal(saved.item.sourceType,"stockIssue");
 assert.equal(saved.item.status,"draft");
 assert.equal(saved.item.lines.length,2);
 assert.equal(saved.item.stockIssueChange.lines[0].quantity,2);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
});

test("project stock issue creates an editable review journal and posts stock, COGS, cost-center ledger and supplier trace only after approval",async()=>{
 const h=harness();
 h.write("documents/PUR-01",{id:"PUR-01",type:"invoice",invoiceType:"purchase",status:"posted",partyId:"VENDOR-01",partyName:"Project Supplier",number:"P-100",date:"2026-11-01",journalId:"PUR-JRN-01",lines:[{kind:"stock",itemCode:"ITEM-01",quantity:10,unitPrice:90}]});
 h.write("journals/PUR-JRN-01",{id:"PUR-JRN-01",number:"PUR-JE-100",status:"posted",type:"journal"});
 h.write("inventory/movements/MOV-PUR-01",{id:"MOV-PUR-01",date:"2026-11-01",kind:"purchase",quantity:10,value:900,unitCost:90,itemCode:"ITEM-01",warehouseCode:"MAIN",invoiceId:"PUR-01",journalId:"PUR-JRN-01",supplierId:"VENDOR-01",supplierName:"Project Supplier",sourcePurchaseInvoiceId:"PUR-01",sourcePurchaseInvoiceNumber:"P-100"});
 const submitted=await h.invoke({action:"submitStockIssue",scope:"project",projectCode:"PRJ-01",date:"2026-12-06",description:"Issue to project",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:90}]});
 assert.equal(submitted.status,"pending_review");
 const draft=h.read("documents/"+submitted.id);
 assert.equal(draft.type,"journal");
 assert.equal(draft.sourceType,"stockIssue");
 assert.equal(draft.stockIssueChange.scope,"project");
 assert.equal(draft.lines.find(line=>line.accountCode==="5100").debit,180);
 assert.equal(draft.lines.find(line=>line.accountCode==="1300").credit,180);
 assert.equal(draft.stockIssueChange.lines[0].supplierAllocations[0].supplierId,"VENDOR-01");
 assert.equal(draft.stockIssueChange.lines[0].supplierAllocations[0].sourcePurchaseInvoiceNumber,"P-100");
 assert.equal(draft.stockIssueChange.lines[0].supplierAllocations[0].sourcePurchaseJournalNumber,"PUR-JE-100");
 assert.equal(draft.lines.find(line=>line.accountCode==="5100").description.includes("P-100"),true);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10,"inventory is unchanged before approval");

 const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 assert.equal(approved.status,"posted");
 assert.equal(h.read("journals/"+submitted.id).status,"posted");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,8);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").value,820);
 const movement=Object.values(h.read("inventory/movements")).find(row=>row.stockIssueId===submitted.id);
 assert.ok(movement);
 assert.equal(movement.quantity,-2);
 assert.equal(movement.value,-180);
 assert.equal(movement.projectCode,"PRJ-01");
 assert.equal(movement.journalId,submitted.id);
 assert.equal(h.read("ledger/5100/2026-12/"+submitted.id+"_1").debit,180);
 assert.equal(h.read("costLedger/PRJ-01/2026-12/"+submitted.id+"_1").debit,180);
 assert.ok(h.readRoot("projects/PRJ-01/events"));
 assert.ok(Object.values(h.readRoot("projects/PRJ-01/events")).some(event=>event.actionCode==="stock_issue"&&event.accountingJournalId===submitted.id));
});

test("project stock issue approval truncates the generated project event note to its 1000-character field limit",async()=>{
 const h=harness();
 const rows=Array.from({length:5},(_,index)=>({itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:1,unitCost:100,description:String(index+1).repeat(250)}));
 const submitted=await h.invoke({action:"submitStockIssue",scope:"project",projectCode:"PRJ-01",date:"2026-12-06",description:"Bulk issue with long item descriptions",lines:rows});
 assert.equal(submitted.status,"pending_review");
 const approved=await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 assert.equal(approved.status,"posted");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,5);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").value,500);
 const event=Object.values(h.readRoot("projects/PRJ-01/events")).find(row=>row.sourceJournalId===submitted.id);
 assert.ok(event);
 assert.equal(event.accountingStatus,"posted");
 assert.equal(event.note.length,1000);
 assert.ok(event.note.length<=1000);
});

test("reviewer can edit the expense and inventory value together before approving stock issue",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitStockIssue",scope:"internal",expenseAccountCode:"6200",date:"2026-12-06",description:"Internal maintenance use",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 const draft=h.read("documents/"+submitted.id);
 const revisedLines=draft.lines.map(line=>({...line,debit:line.accountCode==="6200"?160:0,credit:line.accountCode==="1300"?160:0}));
 const edited=await h.invoke({action:"updateReviewJournal",id:submitted.id,journal:{description:"Internal maintenance issue — revised"},lines:revisedLines});
 assert.equal(edited.status,"pending_review");
 assert.equal(h.read("documents/"+submitted.id).stockIssueChange.lines[0].value,160);
 assert.equal(h.read("documents/"+submitted.id).stockIssueChange.lines[0].unitCost,80);
 await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,8);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").value,840);
 assert.equal(h.read("ledger/6200/2026-12/"+submitted.id+"_1").debit,160);
});

test("stock issue draft journal edits reject quantities above the stock balance before review",async()=>{
 const h=harness();
 const saved=await h.invoke({action:"submitStockIssue",saveAsDraft:true,scope:"internal",expenseAccountCode:"6100",date:"2026-12-06",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 const draft=h.read("documents/"+saved.id);
 const revisedLines=draft.lines.map(line=>({...line,quantity:11,debit:line.accountCode==="6100"?1100:0,credit:line.accountCode==="1300"?1100:0}));
 await assert.rejects(()=>h.invoke({action:"updateReviewJournal",id:saved.id,journal:{description:"Over-issue attempt"},lines:revisedLines}),/تتجاوز الكمية الإجمالية المتاحة بالمخزن/);
 assert.equal(h.read("documents/"+saved.id).status,"draft");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
});

test("submitting a tampered stock issue draft to review rechecks current available quantity",async()=>{
 const h=harness();
 const saved=await h.invoke({action:"submitStockIssue",saveAsDraft:true,scope:"internal",expenseAccountCode:"6100",date:"2026-12-06",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 const draft=h.read("documents/"+saved.id);
 draft.stockIssueChange.lines[0].quantity=11;
 draft.lines=draft.lines.map(line=>({...line,quantity:11}));
 h.write("documents/"+saved.id,draft);
 await assert.rejects(()=>h.invoke({action:"submitStockIssueDraft",id:saved.id}),/تتجاوز الرصيد المتاح بالمخزن/);
 assert.equal(h.read("documents/"+saved.id).status,"draft");
 assert.equal(h.read("reviewQueue/"+saved.id),null);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
});

test("stock issue approval identifies an oversized account code before the generic financial text limit and preserves inventory",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitStockIssue",scope:"internal",expenseAccountCode:"6100",date:"2026-12-06",description:"Validate account code length",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 const draft=h.read("documents/"+submitted.id);
 draft.lines=draft.lines.map(line=>line.accountCode==="6100"?{...line,accountCode:"ACCOUNT-CODE-THAT-IS-LONGER-THAN-32-CHARS"}:line);
 h.write("documents/"+submitted.id,draft);
 await assert.rejects(()=>h.invoke({action:"review",id:submitted.id,decision:"approve"}),/كود الحساب في السطر 1 أطول من الحد المسموح/);
 assert.equal(h.read("documents/"+submitted.id).status,"pending_review");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
 assert.equal(Object.keys(h.read("inventory/movements")||{}).length,0);
});

test("stock issue approval keeps chart account metadata length separate from journal field validation",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitStockIssue",scope:"internal",expenseAccountCode:"6100",date:"2026-12-06",description:"Chart metadata validation",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 const account=h.read("chartOfAccounts/6100");
 h.write("chartOfAccounts/6100",{...account,code:"6100-ACCOUNT-CODE-METADATA-IS-OVER-32-CHARS",name:"مصروفات تشغيلية",subledgerType:"vendor"});
 await assert.rejects(()=>h.invoke({action:"review",id:submitted.id,decision:"approve"}),/يجب اختيار الطرف التحليلي/);
 assert.equal(h.read("documents/"+submitted.id).status,"pending_review");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
 assert.equal(Object.keys(h.read("inventory/movements")||{}).length,0);
});

test("stock issue approval refuses stock changed after the request reached review",async()=>{
 const h=harness();
 const submitted=await h.invoke({action:"submitStockIssue",scope:"internal",expenseAccountCode:"6100",date:"2026-12-06",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 h.write("inventory/balances/MAIN/ITEM-01",{quantity:9,value:900,averageCost:100});
 await assert.rejects(()=>h.invoke({action:"review",id:submitted.id,decision:"approve"}),/رصيد الصنف ITEM-01 تغير بعد إرسال أمر الصرف/);
 assert.equal(h.read("inventory/movements")&&Object.keys(h.read("inventory/movements")).length,0);
 assert.equal(h.read("documents/"+submitted.id).status,"pending_review");
});


test("a manual sales journal must have a linked stock issue COGS journal before approval",async()=>{
 const h=harness();
 const salesJournal={id:"SALE-JRN-01",number:"SALE-100",type:"journal",date:"2026-12-06",description:"Manual goods sale",status:"pending_review",lines:[
  {accountCode:"1210",debit:200,credit:0,partyType:"customer",partyId:"CUSTOMER-01",costCenterId:"PRJ-01",projectCode:"PRJ-01"},
  {accountCode:"4100",debit:0,credit:200,costCenterId:"PRJ-01",projectCode:"PRJ-01"}
 ]};
 h.write("costCenters/PRJ-01",{code:"PRJ-01",name:"Project Alpha",projectCode:"PRJ-01",isProjectCenter:true,active:true});
 h.write("documents/SALE-JRN-01",salesJournal);
 await assert.rejects(()=>h.invoke({action:"review",id:"SALE-JRN-01",decision:"approve"}),/قيد تكلفة بضاعة مباعة مرتبط به/);
 const cogs=await h.invoke({action:"submitStockIssue",scope:"project",projectCode:"PRJ-01",sourceSalesJournalId:"SALE-JRN-01",date:"2026-12-06",description:"COGS for manual sale",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 assert.equal(h.read("documents/SALE-JRN-01/relatedCogsJournalId"),cogs.id);
 await assert.rejects(()=>h.invoke({action:"review",id:cogs.id,decision:"approve"}),/يجب اعتماد قيد المبيعات المرتبط أولًا/);
 await h.invoke({action:"review",id:"SALE-JRN-01",decision:"approve"});
 await h.invoke({action:"review",id:cogs.id,decision:"approve"});
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,8);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").value,800);
 assert.equal(h.read("ledger/5100/2026-12/"+cogs.id+"_1").debit,200);
 assert.equal(h.read("documents/SALE-JRN-01/relatedCogsJournalId"),cogs.id);
});

test("rejecting a manual sales COGS request clears the sales journal dependency so it can be recreated",async()=>{
 const h=harness();
 const salesJournal={id:"SALE-JRN-02",number:"SALE-101",type:"journal",date:"2026-12-06",description:"Manual goods sale",status:"pending_review",lines:[
  {accountCode:"1210",debit:100,credit:0,partyType:"customer",partyId:"CUSTOMER-01",costCenterId:"PRJ-01",projectCode:"PRJ-01"},
  {accountCode:"4100",debit:0,credit:100,costCenterId:"PRJ-01",projectCode:"PRJ-01"}
 ]};
 h.write("costCenters/PRJ-01",{code:"PRJ-01",name:"Project Alpha",projectCode:"PRJ-01",isProjectCenter:true,active:true});
 h.write("documents/SALE-JRN-02",salesJournal);
 const cogs=await h.invoke({action:"submitStockIssue",scope:"project",projectCode:"PRJ-01",sourceSalesJournalId:"SALE-JRN-02",date:"2026-12-06",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:1,unitCost:100}]});
 await h.invoke({action:"review",id:cogs.id,decision:"reject",reason:"Wrong item"});
 assert.equal(h.read("documents/SALE-JRN-02/relatedCogsJournalId"),null);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
});


test("stock issue is saved as an editable draft, then explicitly sent to review without changing stock early",async()=>{
 const h=harness();
 h.write("costCenters/CC-01",{code:"CC-01",name:"Maintenance Center",active:true});
 const saved=await h.invoke({action:"submitStockIssue",saveAsDraft:true,scope:"internal",costCenterCode:"CC-01",expenseAccountCode:"6200",date:"2026-12-06",description:"Draft internal issue",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]});
 assert.equal(saved.status,"draft");
 let draft=h.read("documents/"+saved.id);
 assert.equal(draft.sourceType,"stockIssue");
 assert.equal(draft.lines.find(line=>line.accountCode==="6200").costCenterId,"CC-01");
 assert.equal(h.read("reviewQueue/"+saved.id),null,"a draft must not appear in the review queue");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10,"saving the draft must not change inventory");

 const revisedLines=draft.lines.map(line=>({...line,debit:line.accountCode==="6200"?160:0,credit:line.accountCode==="1300"?160:0}));
 const edited=await h.invoke({action:"updateReviewJournal",id:saved.id,journal:{description:"Draft issue — edited"},lines:revisedLines});
 assert.equal(edited.status,"draft","editing must keep the document as a draft");
 draft=h.read("documents/"+saved.id);
 assert.equal(draft.stockIssueChange.lines[0].value,160);
 assert.equal(draft.stockIssueChange.lines[0].unitCost,80);
 assert.equal(h.read("reviewQueue/"+saved.id),null,"editing must not send the document to review");

 const submitted=await h.invoke({action:"submitStockIssueDraft",id:saved.id});
 assert.equal(submitted.status,"pending_review");
 assert.equal(h.read("reviewQueue/"+saved.id).status,"pending_review");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10,"sending to review must not change inventory");

 await h.invoke({action:"review",id:saved.id,decision:"approve"});
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,8);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").value,840);
 assert.equal(h.read("ledger/6200/2026-12/"+saved.id+"_1").debit,160);
 assert.equal(h.read("costLedger/CC-01/2026-12/"+saved.id+"_1").debit,160);
 const movement=Object.values(h.read("inventory/movements")).find(row=>row.stockIssueId===saved.id);
 assert.equal(movement.costCenterId,"CC-01");
});




test("internal stock issue on the COGS account debits 5100 and credits inventory 1300 only after approval",async()=>{
 const h=harness();
 const saved=await h.invoke({action:"submitStockIssue",saveAsDraft:true,scope:"internal",expenseAccountCode:"5100",date:"2026-12-06",description:"Issue from current warehouse balances",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:3,unitCost:100}]});
 assert.equal(saved.status,"draft");
 const draft=h.read("documents/"+saved.id);
 assert.equal(draft.lines.find(line=>line.accountCode==="5100").debit,300);
 assert.equal(draft.lines.find(line=>line.accountCode==="5100").credit,0);
 assert.equal(draft.lines.find(line=>line.accountCode==="1300").debit,0);
 assert.equal(draft.lines.find(line=>line.accountCode==="1300").credit,300);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10,"creating the editable journal must not change stock");
 const submitted=await h.invoke({action:"submitStockIssueDraft",id:saved.id});
 assert.equal(submitted.status,"pending_review");
 assert.equal(h.read("reviewQueue/"+saved.id).status,"pending_review");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10,"sending to review must not change stock");
 const approved=await h.invoke({action:"review",id:saved.id,decision:"approve",reason:"Approve COGS stock issue"});
 assert.equal(approved.status,"posted");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,7);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").value,700);
 assert.equal(h.read("ledger/5100/2026-12/"+saved.id+"_1").debit,300);
 assert.equal(h.read("ledger/1300/2026-12/"+saved.id+"_2").credit,300);
 const movement=Object.values(h.read("inventory/movements")).find(row=>row.stockIssueId===saved.id);
 assert.equal(movement.quantity,-3);
 assert.equal(movement.value,-300);
});

test("stock issue linked to a sales journal that already generated COGS is rejected",async()=>{
 const h=harness();
 h.write("journals/JRN-SALE-01",{id:"JRN-SALE-01",type:"journal",sourceType:"invoice",sourceId:"INV-SALE-01",status:"posted",lines:[{accountCode:"1210",partyType:"customer",partyId:"CUSTOMER-01",debit:1140},{accountCode:"4100",credit:1000},{accountCode:"2110",credit:140}],relatedCogsJournalId:"COGS-01"});
 await assert.rejects(
  ()=>h.invoke({action:"submitStockIssue",scope:"project",projectCode:"PRJ-01",sourceSalesJournalId:"JRN-SALE-01",date:"2026-12-06",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]}),
  /تكلفة بضاعة مباعة/
 );
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,10);
});

test("legacy COGS link stored only on the invoice document also blocks a second cost entry",async()=>{
 const h=harness();
 h.write("documents/INV-SALE-02",{id:"INV-SALE-02",type:"invoice",invoiceType:"sales",status:"posted",cogsJournalId:"COGS-02"});
 h.write("journals/JRN-SALE-02",{id:"JRN-SALE-02",type:"journal",sourceType:"invoice",sourceId:"INV-SALE-02",status:"posted",lines:[{accountCode:"1210",partyType:"customer",partyId:"CUSTOMER-01",debit:1140},{accountCode:"4100",credit:1000},{accountCode:"2110",credit:140}]});
 await assert.rejects(
  ()=>h.invoke({action:"submitStockIssue",scope:"project",projectCode:"PRJ-01",sourceSalesJournalId:"JRN-SALE-02",date:"2026-12-06",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:2,unitCost:100}]}),
  /تكلفة بضاعة مباعة/
 );
});

test("stock issue purchase trace proportionally allocates weighted-average purchase lots and rebuilds source details for posted journal history",async()=>{
 const h=harness();
 h.write("documents/PUR-A",{id:"PUR-A",type:"invoice",invoiceType:"purchase",status:"posted",partyId:"VENDOR-A",partyName:"Supplier A",number:"INV-A-10",date:"2026-11-01",journalId:"PUR-JRN-A",lines:[{kind:"stock",itemCode:"ITEM-01",quantity:3,unitPrice:50}]});
 h.write("documents/PUR-B",{id:"PUR-B",type:"invoice",invoiceType:"purchase",status:"posted",partyId:"VENDOR-B",partyName:"Supplier B",number:"INV-B-20",date:"2026-11-02",journalId:"PUR-JRN-B",lines:[{kind:"stock",itemCode:"ITEM-01",quantity:7,unitPrice:60}]});
 h.write("journals/PUR-JRN-A",{id:"PUR-JRN-A",number:"PUR-JE-A",status:"posted",type:"journal"});
 h.write("journals/PUR-JRN-B",{id:"PUR-JRN-B",number:"PUR-JE-B",status:"posted",type:"journal"});
 h.write("inventory/movements/MOV-A",{id:"MOV-A",date:"2026-11-01",kind:"purchase",quantity:3,value:150,unitCost:50,itemCode:"ITEM-01",warehouseCode:"MAIN",invoiceId:"PUR-A",journalId:"PUR-JRN-A",supplierId:"VENDOR-A",supplierName:"Supplier A",sourcePurchaseInvoiceId:"PUR-A",sourcePurchaseInvoiceNumber:"INV-A-10"});
 h.write("inventory/movements/MOV-B",{id:"MOV-B",date:"2026-11-02",kind:"purchase",quantity:7,value:420,unitCost:60,itemCode:"ITEM-01",warehouseCode:"MAIN",invoiceId:"PUR-B",journalId:"PUR-JRN-B",supplierId:"VENDOR-B",supplierName:"Supplier B",sourcePurchaseInvoiceId:"PUR-B",sourcePurchaseInvoiceNumber:"INV-B-20"});
 h.root.vendors={
  "VENDOR-A":{code:"VENDOR-A",name:"Supplier A",taxRegistrationNumber:"111222333",phone:"01000000001",email:"a@example.test"},
  "VENDOR-B":{code:"VENDOR-B",name:"Supplier B",taxRegistrationNumber:"444555666",phone:"01000000002"}
 };
 const submitted=await h.invoke({action:"submitStockIssue",scope:"internal",expenseAccountCode:"6100",date:"2026-12-06",description:"FIFO source trace",lines:[{itemCode:"ITEM-01",warehouseCode:"MAIN",quantity:5,unitCost:100}]});
 const draft=h.read("documents/"+submitted.id);
 const allocations=draft.stockIssueChange.lines[0].supplierAllocations;
 assert.equal(allocations.length,2);
 assert.deepEqual(allocations.map(row=>[row.sourcePurchaseInvoiceNumber,row.quantity]),[["INV-A-10",1.5],["INV-B-20",3.5]]);
 assert.equal(allocations[0].sourcePurchaseJournalNumber,"PUR-JE-A");
 assert.equal(allocations[1].sourcePurchaseJournalNumber,"PUR-JE-B");
 assert.equal(allocations[0].cost,150);
 assert.equal(allocations[1].cost,350);
 assert.match(draft.lines.find(line=>line.accountCode==="6100").description,/INV-A-10/);
 assert.match(draft.lines.find(line=>line.accountCode==="6100").description,/INV-B-20/);
 await h.invoke({action:"review",id:submitted.id,decision:"approve"});
 const details=await h.invokeGet(submitted.id);
 assert.equal(details.sourceDetails.kind,"stockIssue");
 assert.equal(details.sourceDetails.lineAllocations[0].stockLotAllocations.length,2);
 assert.equal(details.sourceDetails.lineAllocations[0].stockLotAllocations[0].sourcePurchaseInvoiceNumber,"INV-A-10");
 assert.equal(details.sourceDetails.lineAllocations[0].stockLotAllocations[0].supplierTaxRegistrationNumber,"111222333");
 assert.equal(details.sourceDetails.lineAllocations[0].stockLotAllocations[0].sourcePurchaseJournalNumber,"PUR-JE-A");
 assert.equal(details.item.stockIssueChange.lines[0].supplierAllocations.length,2);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-01").quantity,5);
});
