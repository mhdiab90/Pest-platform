import test from "node:test";
import assert from "node:assert/strict";
import { handleFinancialRequest, DEFAULT_FINANCE_ACCOUNTS } from "../financial-api.js";

function makeHarness(){
 const database={
  chartOfAccounts:Object.fromEntries(DEFAULT_FINANCE_ACCOUNTS.map(account=>[account.code,{...account,active:true}])),
  costCenters:{},
  settings:{accountingStartMonth:"2026-01"}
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
 const profile={uid:"opening-test-admin",role:"admin",status:"active",fullName:"Opening Test"};
 const claims={sub:"opening-test-admin"};
 const invoke=body=>handleFinancialRequest({
  request:{method:"POST"},
  url:new URL("https://example.test/finance"),
  body,claims,profile,env:{},
  hasPermission:()=>true,requirePermission:()=>true,
  adminRead,adminPatch
 });
 return {database,read,invoke};
}

test("opening balances create one reviewable journal and automatically offset to account 3100",async()=>{
 const harness=makeHarness();
 const result=await harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",reference:"OPENING-2025-12-31",
  lines:[
   {accountCode:"1110",debit:100,credit:0},
   {accountCode:"281",debit:0,credit:70,partyType:"vendor",partyId:"VENDOR-01"}
  ]
 });
 assert.equal(result.success,true);
 assert.equal(result.status,"pending_review");
 const journal=harness.read("documents/"+result.id);
 assert.equal(journal.openingBalance,true);
 assert.equal(journal.sourceType,"manual");
 const offset=journal.lines.find(line=>line.accountCode==="3100");
 assert.equal(offset.debit,0);
 assert.equal(offset.credit,30);
 assert.equal(journal.balance.difference,0);
 assert.equal(harness.read("reviewQueue/"+result.id).status,"pending_review");
});

test("opening balances require an analytical party on vendor and customer control accounts",async()=>{
 const harness=makeHarness();
 await assert.rejects(()=>harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",
  lines:[{accountCode:"281",debit:0,credit:10}]
 }),/الطرف التحليلي/);
});

test("opening balances cannot be dated on or after the configured accounting start month",async()=>{
 const harness=makeHarness();
 await assert.rejects(()=>harness.invoke({
  action:"submitOpeningBalances",date:"2026-01-01",
  lines:[{accountCode:"1110",debit:10,credit:0}]
 }),/يجب أن يسبق تاريخ الأرصدة الافتتاحية/);
});

test("opening balances cannot be submitted twice while a prior opening journal remains active",async()=>{
 const harness=makeHarness();
 const input={action:"submitOpeningBalances",date:"2025-12-31",lines:[{accountCode:"1110",debit:100,credit:0}]};
 await harness.invoke(input);
 await assert.rejects(()=>harness.invoke(input),/لا يمكن إنشاء قيد افتتاحي مكرر/);
});


test("opening balances preserve due dates, check numbers and references for analytical lines",async()=>{
 const harness=makeHarness();
 const result=await harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",
  lines:[
   {accountCode:"281",debit:0,credit:70,partyType:"vendor",partyId:"VENDOR-01",dueDate:"2026-02-15",dueReference:"BILL-OPEN-01"},
   {accountCode:"1210",debit:40,credit:0,partyType:"customer",partyId:"CUSTOMER-01",dueDate:"2026-01-20",dueReference:"INV-OPEN-01"}
  ]
 });
 assert.equal(result.status,"pending_review");
 const journal=harness.read("documents/"+result.id);
 const vendorLine=journal.lines.find(line=>line.accountCode==="281");
 const customerLine=journal.lines.find(line=>line.accountCode==="1210");
 assert.equal(vendorLine.dueDate,"2026-02-15");
 assert.equal(vendorLine.dueReference,"BILL-OPEN-01");
 assert.equal(customerLine.dueDate,"2026-01-20");
 assert.equal(customerLine.dueReference,"INV-OPEN-01");
 assert.equal(journal.status,"pending_review");
 assert.equal(harness.read("reviewQueue/"+result.id).status,"pending_review");
});


test("opening bank balance is assigned to the Egyptian Development Export Bank analytic code",async()=>{
 const harness=makeHarness();
 const result=await harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",reference:"OPENING-BANK-EGP",
  lines:[{accountCode:"1120",debit:250000,credit:0}]
 });
 assert.equal(result.status,"pending_review");
 const journal=harness.read("documents/"+result.id);
 const bankLine=journal.lines.find(line=>line.accountCode==="1120");
 assert.ok(bankLine);
 assert.equal(bankLine.partyType,"bankAccount");
 assert.equal(bankLine.partyId,"BDE-EGP");
 assert.equal(bankLine.partyName,"بنك تنمية الصادرات المصري — جنيه مصري");
 assert.equal(bankLine.debit,250000);
 assert.equal(bankLine.credit,0);
});


test("bank master supports separate EGP and USD analytic bank codes under GL 1120",async()=>{
 const harness=makeHarness();
 const egp=await harness.invoke({
  action:"saveMaster",kind:"bankAccounts",
  item:{code:"BDE-EGP",name:"بنك تنمية الصادرات المصري — جنيه مصري",accountCode:"1120",currency:"EGP",isDefault:true}
 });
 const usd=await harness.invoke({
  action:"saveMaster",kind:"bankAccounts",
  item:{code:"BDE-USD",name:"بنك تنمية الصادرات — دولار أمريكي",accountCode:"1120",currency:"USD",isDefault:false}
 });
 assert.equal(egp.success,true);
 assert.equal(usd.success,true);
 assert.equal(harness.read("bankAccounts/BDE-EGP").accountCode,"1120");
 assert.equal(harness.read("bankAccounts/BDE-EGP").currency,"EGP");
 assert.equal(harness.read("bankAccounts/BDE-EGP").isDefault,true);
 assert.equal(harness.read("bankAccounts/BDE-USD").accountCode,"1120");
 assert.equal(harness.read("bankAccounts/BDE-USD").currency,"USD");
 assert.equal(harness.read("bankAccounts/BDE-USD").isDefault,false);
});

test("bank analytic records must use the bank control account and Egyptian pounds as program default",async()=>{
 const harness=makeHarness();
 await assert.rejects(()=>harness.invoke({
  action:"saveMaster",kind:"bankAccounts",
  item:{code:"BANK-WRONG",name:"حساب غير مرتبط بالبنوك",accountCode:"1110",currency:"EGP"}
 }),/الأستاذ التحليلي للبنوك/);
 await assert.rejects(()=>harness.invoke({
  action:"saveMaster",kind:"bankAccounts",
  item:{code:"BANK-USD-DEFAULT",name:"حساب دولار افتراضي",accountCode:"1120",currency:"USD",isDefault:true}
 }),/BDE-EGP فقط/);
});


test("bank opening balances always post to the Egyptian-pound BDE-EGP analytic",async()=>{
 const harness=makeHarness();
 const result=await harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",
  lines:[
   {accountCode:"1120",debit:100,credit:0},
   {accountCode:"1120",debit:80,credit:0,partyType:"bankAccount",partyId:"BDE-USD"},
   {accountCode:"1110",debit:0,credit:180}
  ]
 });
 assert.equal(result.status,"pending_review");
 const journal=harness.read("documents/"+result.id);
 const bankLines=journal.lines.filter(line=>line.accountCode==="1120");
 assert.equal(bankLines.length,2);
 assert.ok(bankLines.every(line=>line.partyType==="bankAccount"&&line.partyId==="BDE-EGP"));
 assert.deepEqual(bankLines.map(line=>line.debit).sort((a,b)=>a-b),[80,100]);
});


test("refundable third-party deposit opening balances require and preserve the due date",async()=>{
 const harness=makeHarness();
 harness.database.chartOfAccounts["1202"]={
  code:"1202",name:"تأمينات مستردة لدى الغير",type:"asset",nature:"debit",isControl:true,
  subledgerType:"securityDepositParty",parentCode:"12",active:true
 };
 harness.database.securityDepositParties={"DEP-1202":{code:"DEP-1202",name:"جهة تأمينات تجريبية",active:true}};
 await assert.rejects(()=>harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",
  lines:[{accountCode:"1202",debit:100,credit:0,partyType:"securityDepositParty",partyId:"DEP-1202"}]
 }),/يجب تحديد تاريخ الاستحقاق/);
 const result=await harness.invoke({
  action:"submitOpeningBalances",date:"2025-12-31",
  lines:[{accountCode:"1202",debit:100,credit:0,partyType:"securityDepositParty",partyId:"DEP-1202",dueDate:"2026-06-30"}]
 });
 const journal=harness.read("documents/"+result.id);
 const dueLine=journal.lines.find(line=>line.accountCode==="1202");
 assert.equal(dueLine.dueDate,"2026-06-30");
 assert.equal(dueLine.partyType,"securityDepositParty");
 assert.equal(dueLine.partyId,"DEP-1202");
});

test("due collection for refundable third-party deposits is reviewable and reserves balances against duplicate overcollection",async()=>{
 const harness=makeHarness();
 harness.database.chartOfAccounts["1202"]={
  code:"1202",name:"تأمينات مستردة لدى الغير",type:"asset",nature:"debit",isControl:true,
  subledgerType:"securityDepositParty",parentCode:"12",active:true
 };
 harness.database.chartOfAccounts["1110"]={
  code:"1110",name:"الخزينة الرئيسية",type:"asset",nature:"debit",isCash:true,active:true
 };
 harness.database.securityDepositParties={"DEP-1202":{code:"DEP-1202",name:"جهة تأمينات تجريبية",active:true}};
 const sourceId="OPENING-DUE-1202";
 harness.database.journals={[sourceId]:{
  id:sourceId,number:"JE-202512-OPENING1202",type:"journal",openingBalance:true,
  date:"2025-12-31",status:"posted",lines:[{
   accountCode:"1202",debit:100,credit:0,partyType:"securityDepositParty",
   partyId:"DEP-1202",partyName:"جهة تأمينات تجريبية",dueDate:"2026-06-30"
  }]
 }};
 const receipt=await harness.invoke({
  action:"submitDueCollection",dueSourceJournalId:sourceId,dueSourceLineNo:1,
  date:"2026-12-22",amount:40,cashAccountCode:"1110",description:"تحصيل جزء من التأمينات"
 });
 assert.equal(receipt.success,true);
 assert.equal(receipt.status,"pending_review");
 const saved=harness.read("documents/"+receipt.id);
 assert.equal(saved.movementType,"due_collection");
 assert.equal(saved.cashDirection,"in");
 assert.equal(saved.dueSourceJournalId,sourceId);
 assert.equal(saved.dueSourceLineNo,1);
 assert.equal(saved.dueAccountCode,"1202");
 assert.equal(saved.duePartyType,"securityDepositParty");
 assert.equal(saved.duePartyId,"DEP-1202");
 assert.equal(harness.read("reviewQueue/"+receipt.id).status,"pending_review");
 const approval=await harness.invoke({action:"review",id:receipt.id,decision:"approve"});
 assert.equal(approval.status,"posted");
 const postedJournal=harness.read("journals/"+approval.journalId);
 const cashLine=postedJournal.lines.find(line=>line.accountCode==="1110");
 const depositCredit=postedJournal.lines.find(line=>line.accountCode==="1202");
 assert.equal(cashLine.debit,40);
 assert.equal(depositCredit.credit,40);
 assert.equal(depositCredit.partyType,"securityDepositParty");
 assert.equal(depositCredit.partyId,"DEP-1202");
 await assert.rejects(()=>harness.invoke({
  action:"submitDueCollection",dueSourceJournalId:sourceId,dueSourceLineNo:1,
  date:"2026-12-22",amount:70,cashAccountCode:"1110",description:"محاولة تحصيل أكبر من المتبقي"
 }),/مبلغ التحصيل أكبر من المتاح/);
});
