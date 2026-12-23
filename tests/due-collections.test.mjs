import test from "node:test";
import assert from "node:assert/strict";
import { buildFinancialDueCollections } from "../financial-api.js";

test("due collections are FIFO, only include posted balances and exclude settled cheque amounts",()=>{
 const chart={
  "1210":{code:"1210",name:"العملاء",type:"asset",nature:"debit",subledgerType:"customer"},
  "281":{code:"281",name:"الموردون",type:"liability",nature:"credit",subledgerType:"vendor"},
  "1130":{code:"1130",name:"شيكات واردة",type:"asset",nature:"debit"},
  "2140":{code:"2140",name:"شيكات صادرة",type:"liability",nature:"credit"},
  "1260":{code:"1260",name:"تأمينات مستردة لدى الغير",type:"asset",nature:"debit",subledgerType:"securityDepositParty"}
 };
 const journals={
  "J-001":{id:"J-001",number:"J-001",date:"2026-01-01",status:"posted",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",partyName:"عميل 1",debit:40,credit:0,dueDate:"2026-01-03",dueReference:"INV-1"},
   {accountCode:"1210",partyType:"customer",partyId:"C-1",partyName:"عميل 1",debit:60,credit:0,dueDate:"2026-01-10",dueReference:"INV-2"},
   {accountCode:"281",partyType:"vendor",partyId:"V-1",partyName:"مورد 1",debit:0,credit:80,dueDate:"2026-01-05",dueReference:"BILL-1"},
   {accountCode:"1130",debit:50,credit:0,dueDate:"2026-01-04",checkNumber:"IN-1"},
   {accountCode:"2140",debit:0,credit:30,dueDate:"2026-01-06",checkNumber:"OUT-1"},
   {accountCode:"1260",partyType:"securityDepositParty",partyId:"DEP-1",partyName:"جهة تأمين",debit:20,credit:0,dueDate:"2026-01-07",dueReference:"DEP-REF"}
  ]},
  "J-002":{id:"J-002",number:"J-002",date:"2026-01-02",status:"posted",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",credit:30,debit:0,description:"تحصيل جزئي"},
   {accountCode:"281",partyType:"vendor",partyId:"V-1",debit:10,credit:0,description:"سداد جزئي"},
   {accountCode:"1130",debit:0,credit:50,checkNumber:"IN-1",description:"تحصيل الشيك"},
   {accountCode:"1260",partyType:"securityDepositParty",partyId:"DEP-1",credit:5,debit:0,description:"رد جزء من التأمين"}
  ]},
  "J-DRAFT":{id:"J-DRAFT",date:"2026-01-01",status:"pending_review",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-2",debit:999,credit:0,dueDate:"2026-01-01"}
  ]}
 };
 const items=buildFinancialDueCollections(journals,chart,"2026-01-10");
 assert.deepEqual(items.map(item=>item.dueDate),[
  "2026-01-03","2026-01-05","2026-01-06","2026-01-07","2026-01-10"
 ]);
 const customer=items.filter(item=>item.accountCode==="1210");
 assert.equal(customer[0].amount,40);
 assert.equal(customer[0].remainingAmount,10);
 assert.equal(customer[1].remainingAmount,60);
 assert.equal(items.find(item=>item.accountCode==="281").remainingAmount,70);
 assert.equal(items.some(item=>item.checkNumber==="IN-1"),false);
 assert.equal(items.find(item=>item.checkNumber==="OUT-1").remainingAmount,30);
 assert.equal(items.find(item=>item.accountCode==="1260").remainingAmount,15);
 assert.equal(items.some(item=>item.partyId==="C-2"),false);
});

test("due collections do not produce an item when all normal-balance amount is cleared",()=>{
 const chart={"1210":{code:"1210",name:"العملاء",type:"asset",nature:"debit",subledgerType:"customer"}};
 const journals={
  invoice:{id:"invoice",status:"posted",date:"2026-01-01",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:100,credit:0,dueDate:"2026-01-02"}
  ]},
  receipt:{id:"receipt",status:"posted",date:"2026-01-03",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:0,credit:100}
  ]}
 };
 assert.deepEqual(buildFinancialDueCollections(journals,chart,"2026-01-10"),[]);
});


test("due collection action metadata edits descriptions, due dates and hides deleted rows",()=>{
 const chart={"1210":{code:"1210",name:"العملاء",type:"asset",nature:"debit",subledgerType:"customer"}};
 const journals={SOURCE:{id:"SOURCE",status:"posted",date:"2026-12-01",lines:[
  {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:100,credit:0,dueDate:"2026-12-10",description:"بيان أصلي"}
 ]}};
 const key="DUE_SOURCE_1";
 const edited=buildFinancialDueCollections(journals,chart,"2026-12-22",{
  [key]:{dueDate:"2026-12-30",description:"بيان معدل",reference:"REF-2",checkNumber:"CH-2"}
 });
 assert.equal(edited.length,1);
 assert.equal(edited[0].dueDate,"2026-12-30");
 assert.equal(edited[0].description,"بيان معدل");
 assert.equal(edited[0].reference,"REF-2");
 assert.equal(edited[0].checkNumber,"CH-2");
 assert.equal(edited[0].dueCollectionKey,key);
 assert.deepEqual(buildFinancialDueCollections(journals,chart,"2026-12-22",{
  [key]:{status:"deleted",deletedAt:10}
 }),[]);
});

test("due collection settlement clears only its linked source row and exposes pending review state",()=>{
 const chart={"1210":{code:"1210",name:"العملاء",type:"asset",nature:"debit",subledgerType:"customer"}};
 const journals={
  SOURCE:{id:"SOURCE",status:"posted",date:"2026-12-01",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:40,credit:0,dueDate:"2026-12-05",dueReference:"INV-1"},
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:60,credit:0,dueDate:"2026-12-10",dueReference:"INV-2"}
  ]},
  SETTLEMENT:{id:"SETTLEMENT",status:"posted",date:"2026-12-11",sourceType:"dueCollectionSettlement",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:0,credit:60,dueCollectionSourceKey:"DUE_SOURCE_2"}
  ]}
 };
 const items=buildFinancialDueCollections(journals,chart,"2026-12-22");
 assert.deepEqual(items.map(item=>[item.dueCollectionKey,item.remainingAmount]),[["DUE_SOURCE_1",40]]);
 const pending=buildFinancialDueCollections({SOURCE:journals.SOURCE},chart,"2026-12-22",{
  "DUE_SOURCE_1":{status:"pending_review",settlementJournalId:"DOC-SETTLE"}
 });
 assert.equal(pending[0].settlementStatus,"pending_review");
 assert.equal(pending[0].settlementJournalId,"DOC-SETTLE");
});
test("an approved due collection settlement keeps the source item in completed history with zero remaining",()=>{
 const chart={"1210":{code:"1210",name:"العملاء",type:"asset",nature:"debit",subledgerType:"customer"}};
 const key="DUE_SOURCE_1";
 const journals={
  SOURCE:{id:"SOURCE",status:"posted",date:"2026-12-01",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:100,credit:0,dueDate:"2026-12-10",description:"بيان الاستحقاق"}
  ]},
  SETTLEMENT:{id:"SETTLEMENT",status:"posted",date:"2026-12-11",sourceType:"dueCollectionSettlement",lines:[
   {accountCode:"1210",partyType:"customer",partyId:"C-1",debit:0,credit:100,dueCollectionSourceKey:key}
  ]}
 };
 const items=buildFinancialDueCollections(journals,chart,"2026-12-22",{
  [key]:{status:"completed",settlementJournalId:"SETTLEMENT",completedJournalId:"SETTLEMENT"}
 });
 assert.equal(items.length,1);
 assert.equal(items[0].dueCollectionKey,key);
 assert.equal(items[0].settlementStatus,"completed");
 assert.equal(items[0].completed,true);
 assert.equal(items[0].remainingAmount,0);
});
