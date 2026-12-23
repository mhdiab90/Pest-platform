import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function makeHarness({direction="receivable",dueDate="2026-12-23",amount=100}={}){
 const database={
  chartOfAccounts:Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map(account=>[String(account.code),{...account,active:true}])),
  costCenters:{},settings:{accountingStartMonth:"2026-01"},
  journals:{
   "SOURCE-JOURNAL":{
    id:"SOURCE-JOURNAL",number:"JRN-SOURCE-1",type:"journal",date:"2026-12-20",status:"posted",
    description:"الاستحقاق الأصلي",currency:"EGP",
    lines:direction==="receivable"
     ?[{accountCode:"1210",partyType:"customer",partyId:"CUSTOMER-1",partyName:"عميل الاختبار",debit:amount,credit:0,dueDate,dueReference:"INV-DUE-1",description:"فاتورة مستحقة"}]
     :[{accountCode:"281",partyType:"vendor",partyId:"VENDOR-1",partyName:"مورد الاختبار",debit:0,credit:amount,dueDate,dueReference:"BILL-DUE-1",description:"فاتورة مورد مستحقة"}]
   }
  },
  documents:{},reviewQueue:{},periods:{},ledger:{},partyLedger:{},audit:{},dueCollectionActions:{}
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
 const profile={uid:"due-collection-admin",role:"admin",status:"active",fullName:"Due Collection Test"};
 const claims={sub:"due-collection-admin"};
 const invoke=body=>handleFinancialRequest({
  request:{method:"POST"},url:new URL("https://example.test/finance"),body,claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch
 });
 const invokeGet=resource=>handleFinancialRequest({
  request:{method:"GET"},url:new URL("https://example.test/finance?resource="+encodeURIComponent(resource)),body:{},claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,adminRead,adminPatch
 });
 return {database,read,invoke,invokeGet};
}

const dueKey="DUE_SOURCE-JOURNAL_1";

test("ending a receivable creates one balanced collection journal and approval completes the due item",async()=>{
 const h=makeHarness();
 const result=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(result.success,true);
 assert.equal(result.created,true);
 assert.equal(result.status,"pending_review");
 const pending=h.read("documents/"+result.id);
 assert.equal(pending.sourceType,"dueCollectionSettlement");
 assert.equal(pending.dueCollectionKey,dueKey);
 assert.equal(pending.status,"pending_review");
 assert.equal(pending.lines.find(line=>line.accountCode==="1110").debit,100);
 const receivableLine=pending.lines.find(line=>line.accountCode==="1210");
 assert.equal(receivableLine.credit,100);
 assert.equal(receivableLine.partyType,"customer");
 assert.equal(receivableLine.partyId,"CUSTOMER-1");
 assert.equal(receivableLine.dueCollectionSourceKey,dueKey);
 assert.equal(h.read("reviewQueue/"+result.id).status,"pending_review");
 assert.equal(h.read("dueCollectionActions/"+dueKey).status,"pending_review");
 const second=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(second.created,false);
 assert.equal(second.alreadyExists,true);
 assert.equal(second.id,result.id);
 assert.equal(Object.keys(h.read("documents")).length,1,"a second click must not create another journal");
 const approved=await h.invoke({action:"review",id:result.id,decision:"approve"});
 assert.equal(approved.status,"posted");
 assert.equal(h.read("dueCollectionActions/"+dueKey).status,"completed");
 assert.equal(h.read("dueCollectionActions/"+dueKey).completedJournalId,result.id);
 const listed=await h.invokeGet("dueCollections");
 const completedItem=listed.items.find(item=>item.dueCollectionKey===dueKey);
 assert.ok(completedItem,"an approved due item remains visible in the completed register");
 assert.equal(completedItem.settlementStatus,"completed");
 assert.equal(completedItem.completed,true);
 assert.equal(completedItem.remainingAmount,0);
 const afterApproval=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(afterApproval.created,false);
 assert.equal(afterApproval.completed,true);
 assert.equal(afterApproval.id,result.id);
});

test("ending a payable creates the debit to supplier control and credit to treasury",async()=>{
 const h=makeHarness({direction:"payable",amount:275});
 const result=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 const journal=h.read("documents/"+result.id);
 assert.equal(result.created,true);
 assert.equal(journal.lines.find(line=>line.accountCode==="281").debit,275);
 assert.equal(journal.lines.find(line=>line.accountCode==="281").credit,0);
 assert.equal(journal.lines.find(line=>line.accountCode==="1110").credit,275);
 assert.equal(journal.lines.find(line=>line.accountCode==="1110").debit,0);
});

test("returning a settlement journal keeps the row locked and rejection allows a safe retry",async()=>{
 const h=makeHarness();
 const first=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 await h.invoke({action:"review",id:first.id,decision:"return",reason:"راجع المستند"});
 assert.equal(h.read("dueCollectionActions/"+dueKey).status,"needs_correction");
 const blocked=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(blocked.created,false);
 assert.equal(blocked.id,first.id);
 const resubmitted=await h.invoke({action:"updateReviewJournal",id:first.id,journal:{description:"تمت مراجعة بيانات السداد"}});
 assert.equal(resubmitted.status,"pending_review");
 await h.invoke({action:"review",id:first.id,decision:"reject",reason:"رفض"});
 assert.equal(h.read("dueCollectionActions/"+dueKey).status,"open");
 assert.equal(h.read("dueCollectionActions/"+dueKey).settlementJournalId,"");
 const retry=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(retry.created,true);
 assert.notEqual(retry.id,first.id);
 assert.equal(retry.status,"pending_review");
});

test("due collection statement can be edited or hidden without editing the original posted journal",async()=>{
 const h=makeHarness();
 const edited=await h.invoke({
  action:"updateDueCollection",dueCollectionKey:dueKey,dueDate:"2026-12-30",
  description:"بيان بعد التعديل",reference:"REF-EDITED",checkNumber:"CH-EDITED"
 });
 assert.equal(edited.success,true);
 const rows=await h.invokeGet("dueCollections");
 assert.equal(rows.items[0].dueDate,"2026-12-30");
 assert.equal(rows.items[0].description,"بيان بعد التعديل");
 assert.equal(rows.items[0].reference,"REF-EDITED");
 assert.equal(rows.items[0].checkNumber,"CH-EDITED");
 assert.equal(h.read("journals/SOURCE-JOURNAL").lines[0].dueDate,"2026-12-23","posted source journal remains immutable");
 const deleted=await h.invoke({action:"deleteDueCollection",dueCollectionKey:dueKey});
 assert.equal(deleted.deleted,true);
 const after=await h.invokeGet("dueCollections");
 assert.equal(after.items.length,0);
 assert.equal(h.read("journals/SOURCE-JOURNAL").status,"posted","delete only hides the follow-up item, not the source journal");
});

test("a due collection item with an existing pending or posted settlement cannot create another journal",async()=>{
 const h=makeHarness();
 const first=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 const duplicate=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(duplicate.id,first.id);
 assert.equal(duplicate.created,false);
 assert.equal(Object.keys(h.read("documents")).length,1);
});
test("deleting a settlement journal from review keeps the due item visible and ready for retry",async()=>{
 const h=makeHarness();
 const first=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-22"});
 assert.equal(first.created,true);
 const deleted=await h.invoke({action:"deleteJournal",id:first.id,reason:"حذف قيد الإنهاء من المراجعة"});
 assert.equal(deleted.deleted,true);
 assert.equal(h.read("documents/"+first.id),null);
 const action=h.read("dueCollectionActions/"+dueKey);
 assert.equal(action.status,"deleted");
 assert.equal(action.settlementJournalId,"");
 assert.equal(action.deletedSettlementJournalId,first.id);
 assert.equal(action.lastSettlementStatus,"deleted");
 // Simulate records saved by the previous version, which retained the deleted journal ID.
 h.database.dueCollectionActions[dueKey]={...action,settlementJournalId:first.id};
 const listed=await h.invokeGet("dueCollections");
 const deletedItem=listed.items.find(item=>item.dueCollectionKey===dueKey);
 assert.ok(deletedItem,"the source due item must remain visible after its review journal is deleted");
 assert.equal(deletedItem.settlementStatus,"deleted");
 assert.equal(deletedItem.settlementJournalId,"","the deleted journal must no longer lock the due item");
 assert.equal(deletedItem.deletedSettlementJournalId,first.id);
 assert.equal(deletedItem.remainingAmount,100);
 const retry=await h.invoke({action:"settleDueCollection",dueCollectionKey:dueKey,date:"2026-12-23"});
 assert.equal(retry.created,true,"the user can create a new settlement journal");
 assert.notEqual(retry.id,first.id);
 assert.equal(retry.status,"pending_review");
 assert.equal(h.read("dueCollectionActions/"+dueKey).settlementAttempts,2);
});
