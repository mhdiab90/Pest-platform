import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function makeHarness({movement={id:"MOV-1",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:10,value:1000,unitCost:100,createdAt:1},stock={quantity:10,value:1000,averageCost:100},journals={}}={}){
 const database={
  chartOfAccounts:Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map(account=>[account.code,{...account,active:true}])),
  costCenters:{},items:{"ITEM-1":{code:"ITEM-1",name:"Test item",active:true}},
  inventory:{balances:{MAIN:{"ITEM-1":stock}},movements:{[movement.id]:movement}},
  journals,documents:{},reviewQueue:{},periods:{},ledger:{},settings:{}
 };
 const parts=path=>String(path||"").split("/").filter(Boolean);
 const read=path=>parts(path).reduce((value,key)=>value&&Object.prototype.hasOwnProperty.call(value,key)?value[key]:null,database);
 const write=(path,value)=>{
  const keys=parts(path),last=keys.pop();let parent=database;
  for(const key of keys){if(!parent[key]||typeof parent[key]!=="object")parent[key]={};parent=parent[key];}
  if(value===null)delete parent[last];else parent[last]=value;
 };
 const adminRead=async path=>read(path);
 const adminPatch=async updates=>{for(const [path,value] of Object.entries(updates))write(path,value);return true;};
 const profile={uid:"inventory-admin",role:"admin",status:"active",fullName:"Inventory Test"};
 const claims={sub:"inventory-admin"};
 const invoke=(body)=>handleFinancialRequest({
  request:{method:"POST"},url:new URL("https://example.test/finance"),body,claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch
 });
 const report=()=>handleFinancialRequest({
  request:{method:"GET"},url:new URL("https://example.test/finance?resource=inventoryReconciliation"),body:{},claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch
 });
 return {database,read,invoke,report};
}

test("editing an orphan inventory movement queues a balanced stock-control journal and applies only after approval",async()=>{
 const h=makeHarness();
 const result=await h.invoke({action:"changeInventoryMovement",mode:"editMovement",movementId:"MOV-1",itemCode:"ITEM-1",warehouseCode:"MAIN",date:"2025-12-01",kind:"purchase",quantity:10,value:800});
 assert.equal(result.pendingReview,true);
 assert.equal(h.read("inventory/movements/MOV-1").value,1000,"stock is not changed before approval");
 const pending=h.read("documents/"+result.id);
 assert.equal(pending.status,"pending_review");
 assert.equal(pending.inventoryMovementChange.mode,"editMovement");
 assert.equal(pending.lines.find(line=>line.accountCode==="1300").debit,800);
 const approved=await h.invoke({action:"review",id:result.id,decision:"approve"});
 assert.equal(approved.status,"posted");
 assert.equal(h.read("inventory/movements/MOV-1").value,800);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,800);
 assert.equal(h.read("journals/"+result.id).status,"posted");
});

test("deleting an orphan movement clears its quantity and value and queues the matching ledger correction",async()=>{
 const h=makeHarness({journals:{"OPEN-GL":{id:"OPEN-GL",status:"posted",type:"journal",date:"2025-12-01",lines:[{accountCode:"1300",debit:1000,credit:0},{accountCode:"3100",debit:0,credit:1000}]}}});
 const result=await h.invoke({action:"changeInventoryMovement",mode:"deleteMovement",movementId:"MOV-1",itemCode:"ITEM-1",warehouseCode:"MAIN"});
 assert.equal(result.pendingReview,true);
 assert.ok(result.deltaValue<0);
 await h.invoke({action:"review",id:result.id,decision:"approve"});
 assert.equal(h.read("inventory/movements/MOV-1"),null);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,0);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0);
});


test("a movement cancelled by journal deletion can be permanently removed without changing the already-reversed stock balance",async()=>{
 const movement={id:"MOV-CANCELLED",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:10,value:1000,unitCost:100,createdAt:1,invoiceId:"INV-CANCELLED",journalId:"JRN-DELETED",cancelledByJournalDeletion:true,reversedByJournalId:"DELETED_JRN-DELETED"};
 const h=makeHarness({movement,stock:{quantity:0,value:0,averageCost:0}});
 h.database.documents["INV-CANCELLED"]={id:"INV-CANCELLED",type:"invoice",status:"cancelled"};
 const result=await h.invoke({action:"changeInventoryMovement",mode:"deleteMovement",movementId:"MOV-CANCELLED",itemCode:"ITEM-1",warehouseCode:"MAIN"});
 assert.equal(result.applied,true);
 assert.equal(result.pendingReview,false);
 assert.equal(result.deltaValue,0);
 assert.equal(h.read("inventory/movements/MOV-CANCELLED"),null);
 assert.deepEqual(h.read("inventory/balances/MAIN/ITEM-1"),{quantity:0,value:0,averageCost:0,updatedAt:h.read("inventory/balances/MAIN/ITEM-1").updatedAt,updatedBy:"inventory-admin"});
 assert.equal(Object.keys(h.read("reviewQueue")||{}).length,0);
});

test("a movement cancelled by journal deletion can be cleaned up but cannot be edited",async()=>{
 const movement={id:"MOV-CANCELLED-EDIT",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:10,value:1000,unitCost:100,createdAt:1,cancelledByJournalDeletion:true};
 const h=makeHarness({movement});
 await assert.rejects(()=>h.invoke({action:"changeInventoryMovement",mode:"editMovement",movementId:"MOV-CANCELLED-EDIT",itemCode:"ITEM-1",warehouseCode:"MAIN",date:"2025-12-01",kind:"purchase",quantity:9,value:900}),/ملغاة بحذف القيد/);
});

test("setting a stock balance to zero can repair an orphan balance even when its movement record is missing",async()=>{
 const movement={id:"OLD",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:0,value:0,createdAt:1,cancelledByJournalDeletion:true};
 const h=makeHarness({movement,stock:{quantity:8,value:640,averageCost:80}});
 const result=await h.invoke({action:"changeInventoryMovement",mode:"setBalance",itemCode:"ITEM-1",warehouseCode:"MAIN",date:"2025-12-22",quantity:0,value:0});
 assert.equal(result.applied,true);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,0);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0);
});

test("posted invoice-linked movements cannot be changed independently",async()=>{
 const movement={id:"MOV-POSTED",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:10,value:1000,unitCost:100,createdAt:1,invoiceId:"INV-1",journalId:"JRN-1"};
 const h=makeHarness({movement,journals:{"JRN-1":{id:"JRN-1",status:"posted",type:"journal",lines:[]}}});
 await assert.rejects(()=>h.invoke({action:"changeInventoryMovement",mode:"deleteMovement",movementId:"MOV-POSTED",itemCode:"ITEM-1",warehouseCode:"MAIN"}),/مرتبطة بقيد مرحّل/);
});

test("inventory replay refuses a deletion that would make historical issue quantities negative",async()=>{
 const purchase={id:"PUR",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:3,value:300,unitCost:100,createdAt:1};
 const sale={id:"SALE",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-5,value:-500,unitCost:100,createdAt:2};
 const h=makeHarness({movement:purchase,stock:{quantity:-2,value:-200,averageCost:100}});
 h.database.inventory.movements.SALE=sale;
 await assert.rejects(()=>h.invoke({action:"changeInventoryMovement",mode:"deleteMovement",movementId:"PUR",itemCode:"ITEM-1",warehouseCode:"MAIN"}),/رصيد كمية سالب/);
});

test("zeroing a stock item can clear an exact two-piastre rounding residual through a reviewable rounding journal",async()=>{
 const purchase={id:"PUR-ROUND",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:1,value:1,unitCost:1,createdAt:1};
 const issue={id:"ISSUE-ROUND",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-1,value:-0.98,unitCost:0.98,createdAt:2};
 const h=makeHarness({movement:purchase,stock:{quantity:0,value:0.02,averageCost:0},journals:{"OPEN-GL":{id:"OPEN-GL",status:"posted",type:"journal",date:"2025-12-02",lines:[{accountCode:"1300",debit:0.02,credit:0},{accountCode:"3100",debit:0,credit:0.02}]}}});
 h.database.chartOfAccounts["7902"]={code:"7902",name:"فروق تقريب مدينة",type:"expense",nature:"debit",active:true};
 h.database.inventory.movements[issue.id]=issue;
 const result=await h.invoke({action:"changeInventoryMovement",mode:"setBalance",itemCode:"ITEM-1",warehouseCode:"MAIN",date:"2025-12-03",quantity:0,value:0,description:"إقفال فرق تقريب مخزون 0.02"});
 assert.equal(result.pendingReview,true);
 assert.equal(result.deltaValue,-0.02);
 assert.equal(result.resultBalance.quantity,0);
 assert.equal(result.resultBalance.value,0);
 const pending=h.read("documents/"+result.id);
 assert.equal(pending.status,"pending_review");
 assert.equal(pending.lines.find(line=>line.accountCode==="7902").debit,0.02);
 assert.equal(pending.lines.find(line=>line.accountCode==="1300").credit,0.02);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0.02,"the stock value is unchanged until the journal is approved");
 const approved=await h.invoke({action:"review",id:result.id,decision:"approve",reason:"Approve rounding difference"});
 assert.equal(approved.status,"posted");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,0);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0);
 assert.equal(h.read("journals/"+result.id).status,"posted");
 const journalMonth=pending.date.slice(0,7);
 assert.equal(h.read("ledger/7902/"+journalMonth+"/"+result.id+"_1").debit,0.02);
 assert.equal(h.read("ledger/1300/"+journalMonth+"/"+result.id+"_2").credit,0.02);
 const adjustment=Object.values(h.read("inventory/movements")).find(row=>row.id===pending.inventoryMovementChange.movementId);
 assert.equal(adjustment.quantity,0);
 assert.equal(adjustment.value,-0.02);
 assert.equal(adjustment.journalId,result.id,"approved adjustment movements must keep their posting journal link");
 assert.equal(adjustment.inventoryAdjustmentJournalId,result.id,"approved adjustment movements identify their adjustment journal");
});

test("zeroing a stock item does not bypass the undistributed-value guard for a residual above two piastres",async()=>{
 const purchase={id:"PUR-ROUND-LARGE",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:1,value:1,unitCost:1,createdAt:1};
 const issue={id:"ISSUE-ROUND-LARGE",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-1,value:-0.97,unitCost:0.97,createdAt:2};
 const h=makeHarness({movement:purchase,stock:{quantity:0,value:0.03,averageCost:0}});
 h.database.inventory.movements[issue.id]=issue;
 await assert.rejects(()=>h.invoke({action:"changeInventoryMovement",mode:"setBalance",itemCode:"ITEM-1",warehouseCode:"MAIN",date:"2025-12-03",quantity:0,value:0}),/كمية الصنف ITEM-1 ستصبح صفرًا مع بقاء قيمة مخزون غير موزعة/);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0.03);
});


test("inventory reconciliation exposes the repair action from the pending stock issue document even when the journal mirror is incomplete",async()=>{
 const issueId="JRN-STALE-ISSUE-REPORT";
 const movement={id:"MOV-STALE-ISSUE-REPORT",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:7,value:700,averageCost:100}});
 h.database.documents[issueId]={
  id:issueId,sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:1000,averageCost:100}}},
  lines:[{accountCode:"5100",debit:300,credit:0,itemCode:"ITEM-1",warehouseCode:"MAIN"},{accountCode:"1300",debit:0,credit:300,itemCode:"ITEM-1",warehouseCode:"MAIN"}]
 };
 h.database.journals[issueId]={id:issueId,status:"pending_review",sourceType:"stockIssue"};
 const result=await h.report();
 const check=result.report.journalChecks.find(row=>row.journalId===issueId);
 assert.ok(check);
 assert.equal(check.status,"pending_review");
 assert.equal(check.canRepairUnpostedStockIssue,true);
});

test("repairing an unposted stock issue restores its original stock snapshot exactly once",async()=>{
 const issueId="JRN-STALE-ISSUE";
 const movement={id:"MOV-STALE-ISSUE",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:7,value:700,averageCost:100}});
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:1000,averageCost:100}}
  },
  lines:[{accountCode:"5100",debit:300,credit:0,itemCode:"ITEM-1",warehouseCode:"MAIN"},{accountCode:"1300",debit:0,credit:300,itemCode:"ITEM-1",warehouseCode:"MAIN"}]
 };
 const result=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(result.repaired,true);
 assert.equal(result.restoredItems,1);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,10);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,1000);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE/cancelledByJournalUnpost"),true);
 assert.equal(h.read("documents/"+issueId+"/status"),"pending_review","the repair must not change the journal workflow status");
 const repeated=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(repeated.repaired,false,"a second repair must not restore the same movement twice");
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,10);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,1000);
});

test("repairing an unposted stock issue accepts its explicit stock issue metadata when the legacy type field is absent",async()=>{
 const issueId="JRN-STALE-ISSUE-NO-TYPE";
 const movement={id:"MOV-STALE-ISSUE-NO-TYPE",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:7,value:700,averageCost:100}});
 h.database.documents[issueId]={
  id:issueId,sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:1000,averageCost:100}}}
 };
 const result=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(result.repaired,true);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,10);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-NO-TYPE/cancelledByJournalUnpost"),true);
});

test("repairing an unposted stock issue fixes a legacy double-applied negative stock effect exactly once",async()=>{
 const issueId="JRN-STALE-ISSUE-DOUBLE";
 const movement={id:"MOV-STALE-ISSUE-DOUBLE",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-10,value:-937.5,unitCost:93.75,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:-10,value:-937.5,averageCost:93.75}});
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:10,value:937.5}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:937.5,averageCost:93.75}}
  }
 };
 const result=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(result.repaired,true);
 assert.equal(result.restoredItems,1);
 assert.equal(result.legacyDoubleAppliedItems,1);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,10);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,937.5);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-DOUBLE/cancelledByJournalUnpost"),true);
 const repeated=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(repeated.repaired,false);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,10);
});

test("repairing a legacy double-applied stock issue accepts only the recognized 0.02 zero-quantity rounding residual",async()=>{
 const issueId="JRN-STALE-ISSUE-ROUNDING-002";
 const movement={id:"MOV-STALE-ISSUE-ROUNDING-002",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-15,value:-4539.45,unitCost:302.63,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:-15,value:-4539.45,averageCost:302.63}});
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:15,value:4539.45}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:15,value:4539.47,averageCost:302.63}}
  }
 };
 const result=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(result.repaired,true);
 assert.equal(result.legacyDoubleAppliedItems,1);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,15);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,4539.47);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-ROUNDING-002/cancelledByJournalUnpost"),true);
});

test("repairing a legacy double-applied stock issue does not accept unexplained value differences outside the rounding residual",async()=>{
 const issueId="JRN-STALE-ISSUE-ROUNDING-003";
 const movement={id:"MOV-STALE-ISSUE-ROUNDING-003",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-15,value:-4539.45,unitCost:302.63,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:-15,value:-4539.44,averageCost:302.63}});
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:15,value:4539.45}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:15,value:4539.47,averageCost:302.63}}
  }
 };
 await assert.rejects(()=>h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId}),/توقف الإصلاح الآمن للصنف/);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,-15);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,-4539.44);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-ROUNDING-003/cancelledByJournalUnpost"),null);
});

test("repairing an unposted stock issue marks a balance already at its snapshot without changing its amount",async()=>{
 const issueId="JRN-STALE-ISSUE-ALREADY-RESTORED";
 const movement={id:"MOV-STALE-ISSUE-ALREADY-RESTORED",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-10,value:-937.5,unitCost:93.75,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:10,value:937.5,averageCost:93.75}});
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:10,value:937.5}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:937.5,averageCost:93.75}}
  }
 };
 const result=await h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId});
 assert.equal(result.repaired,true);
 assert.equal(result.alreadyAtSnapshotItems,1);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,10);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-ALREADY-RESTORED/cancelledByJournalUnpost"),true);
});

test("synchronizing a stock issue snapshot removes purchase movements unposted after the snapshot exactly once",async()=>{
 const issueId="JRN-SNAPSHOT-SOURCE-UNPOST";
 const issueMovement={id:"MOV-SNAPSHOT-ISSUE",date:"2025-12-06",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:150,stockIssueId:issueId,journalId:issueId,cancelledByJournalUnpost:true,unpostedAt:500};
 const h=makeHarness({movement:issueMovement,stock:{quantity:15,value:1500,averageCost:100,lastStockIssueUnpostRepairId:issueId}});
 h.database.inventory.movements["MOV-PURCHASE-OLD-A"]={
  id:"MOV-PURCHASE-OLD-A",date:"2025-11-30",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",
  quantity:10,value:1000,unitCost:100,createdAt:10,invoiceId:"PINV-A",journalId:"JRN-PUR-A",
  cancelledByJournalUnpost:true,unpostedAt:600,unpostJournalId:"JRN-PUR-A"
 };
 h.database.inventory.movements["MOV-PURCHASE-OLD-B"]={
  id:"MOV-PURCHASE-OLD-B",date:"2025-12-01",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",
  quantity:5,value:500,unitCost:100,createdAt:20,invoiceId:"PINV-B",journalId:"JRN-PUR-B",
  cancelledByJournalDeletion:true,reversedAt:700,reversedByJournalId:"DELETED-JRN-PUR-B"
 };
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-06",createdAt:100,unpostedAt:500,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:15,value:1500,averageCost:100}}
  }
 };
 const report=await h.report();
 assert.equal(report.report.stockSnapshotRepairs.length,1);
 assert.equal(report.report.stockSnapshotRepairs[0].canRepair,true);
 assert.equal(report.report.stockSnapshotRepairs[0].cancelledSourceMovementCount,2);
 const result=await h.invoke({action:"repairUnpostedStockIssueSnapshotAfterSourceUnposts",id:issueId});
 assert.equal(result.repaired,true);
 assert.equal(result.correctedItems,1);
 assert.equal(result.cancelledSourceMovementCount,2);
 assert.equal(result.removedSourceValue,1500);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,0);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0);
 assert.equal(h.read("inventory/movements/MOV-PURCHASE-OLD-A/cancelledByJournalUnpost"),true);
 assert.equal(h.read("inventory/movements/MOV-PURCHASE-OLD-B/cancelledByJournalDeletion"),true);
 const repeated=await h.invoke({action:"repairUnpostedStockIssueSnapshotAfterSourceUnposts",id:issueId});
 assert.equal(repeated.repaired,false);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,0);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,0);
});

test("snapshot source-unpost synchronization refuses balances with a newer active movement",async()=>{
 const issueId="JRN-SNAPSHOT-SOURCE-LATER-ACTIVE";
 const issueMovement={id:"MOV-SNAPSHOT-ISSUE-LATER",date:"2025-12-06",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:150,stockIssueId:issueId,journalId:issueId,cancelledByJournalUnpost:true,unpostedAt:500};
 const h=makeHarness({movement:issueMovement,stock:{quantity:15,value:1500,averageCost:100,lastStockIssueUnpostRepairId:issueId}});
 h.database.inventory.movements["MOV-PURCHASE-CANCELLED"]={
  id:"MOV-PURCHASE-CANCELLED",date:"2025-11-30",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",
  quantity:10,value:1000,unitCost:100,createdAt:10,cancelledByJournalUnpost:true,unpostedAt:600
 };
 h.database.inventory.movements["MOV-NEW-ACTIVE"]={
  id:"MOV-NEW-ACTIVE",date:"2025-12-06",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",
  quantity:2,value:200,unitCost:100,createdAt:800
 };
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-06",createdAt:100,unpostedAt:500,
  stockIssueChange:{lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],stockSnapshots:{"MAIN|ITEM-1":{quantity:15,value:1500,averageCost:100}}}
 };
 await assert.rejects(()=>h.invoke({action:"repairUnpostedStockIssueSnapshotAfterSourceUnposts",id:issueId}),/حركة نشطة أُنشئت بعد لقطة الصرف/);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,15);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,1500);
});

test("repairing an unposted stock issue reports precise balance diagnostics without changing stock when the snapshot check fails",async()=>{
 const issueId="JRN-STALE-ISSUE-DIAGNOSTIC";
 const movement={id:"MOV-STALE-ISSUE-DIAGNOSTIC",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:6,value:650,averageCost:108.33}});
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:1000,averageCost:100}}
  }
 };
 await assert.rejects(
  ()=>h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId}),
  error=>/لقطة ما قبل الصرف/.test(error.message)&&/الرصيد الحالي/.test(error.message)&&/الفرق الحالي عن المتوقع/.test(error.message)
 );
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,6);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").value,650);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-DIAGNOSTIC/cancelledByJournalUnpost"),null);
});

test("repairing an unposted stock issue refuses to overwrite later inventory movements",async()=>{
 const issueId="JRN-STALE-ISSUE-LATER";
 const movement={id:"MOV-STALE-ISSUE-LATER",date:"2025-12-02",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"sale",quantity:-3,value:-300,unitCost:100,createdAt:2,stockIssueId:issueId,journalId:issueId};
 const h=makeHarness({movement,stock:{quantity:8,value:800,averageCost:100}});
 h.database.inventory.movements["MOV-LATER"]={id:"MOV-LATER",date:"2025-12-03",itemCode:"ITEM-1",warehouseCode:"MAIN",kind:"purchase",quantity:1,value:100,unitCost:100,createdAt:3};
 h.database.documents[issueId]={
  id:issueId,type:"journal",sourceType:"stockIssue",status:"pending_review",date:"2025-12-02",createdAt:1,unpostedAt:5,
  stockIssueChange:{
   lines:[{itemCode:"ITEM-1",warehouseCode:"MAIN",quantity:3,value:300}],
   stockSnapshots:{"MAIN|ITEM-1":{quantity:10,value:1000,averageCost:100}}
  }
 };
 await assert.rejects(()=>h.invoke({action:"repairUnpostedStockIssueMovements",id:issueId}),/لديه حركة مخزنية لاحقة/);
 assert.equal(h.read("inventory/balances/MAIN/ITEM-1").quantity,8);
 assert.equal(h.read("inventory/movements/MOV-STALE-ISSUE-LATER/cancelledByJournalUnpost"),null);
});
