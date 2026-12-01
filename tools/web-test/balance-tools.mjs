import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import { balanceAccounts,balanceHistory,balancePreview,balancePlan,withBalanceDocuments,BALANCE_MAX_SOURCES } from "../../web/balance-tools.mjs";
import { accountBalance } from "../../web/finance-tools.mjs";

const at=(y,m,d)=>new Date(y,m-1,d,12).getTime(),now=at(2026,11,26);
const fixture=()=>({user:{uid:"asha",name:"Asha"},familyId:"family",space:"all",now,items:[
  {id:"a1",type:"account",title:"HDFC Savings",openingBalance:50000,openingDateMillis:at(2026,11,1)},
  {id:"a2",type:"account",title:"Cash",category:"Cash",openingBalance:2000},
  {id:"d1",type:"debit_card",title:"HDFC Debit",accountId:"a1"}],expenses:[
  {id:"t1",type:"INCOME",amountInr:100000,dateMillis:at(2026,11,1),accountId:"a1"},
  {id:"t2",type:"EXPENSE",amountInr:3000,dateMillis:at(2026,11,3),paymentMethod:"UPI",accountId:"a1"},
  {id:"t3",type:"EXPENSE",amountInr:8000,dateMillis:at(2026,11,2),paymentMethod:"Credit card",card:"HDFC Millennia"},
  {id:"t4",type:"EXPENSE",amountInr:1500,dateMillis:at(2026,11,20),paymentMethod:"Credit card",cardId:"c1"},
  {id:"t5",type:"CARD_PAYMENT",amountInr:5000,dateMillis:at(2026,11,15),accountId:"a1",cardId:"c1"},
  {id:"t6",type:"TRANSFER",amountInr:4000,dateMillis:at(2026,11,10),accountId:"a1",toAccountId:"a2"},
  {id:"t7",type:"EXPENSE",amountInr:2500,dateMillis:at(2026,11,12),paymentMethod:"Debit card",card:"HDFC Debit"},
  {id:"t8",type:"BILL",amountInr:1840,dateMillis:at(2026,11,30),isPaid:false,accountId:"a1"},
  {id:"t9",type:"EXPENSE",amountInr:999,dateMillis:at(2026,10,20),accountId:"a1"},
  {id:"t10",type:"INCOME",amountInr:1000,dateMillis:at(2026,11,21),cardId:"c1",notExpense:true},
  {id:"t11",type:"EXPENSE",amountInr:7777,dateMillis:at(2026,11,4),accountId:"a1",isDeleted:true}]});
const preview=(state,value="135000.25",extra={})=>balancePreview(state,{record:{id:"a1",private:false},statementBalance:value,operationId:"adjustment_operation_1",...extra});
function apply(state,plan){let next=structuredClone(state);for(const change of plan.mutations){const existing=next[change.collection].find((row)=>row.id===change.id&&!!row._private===change.private);next=withBalanceDocuments(next,[{...change,data:{...(change.op==="update"?existing:{}),...change.data}}]);}return next;}

test("same native LedgerTest account/transfer/debit fixture feeds a signed reconciliation",()=>{
  const state=fixture(),accounts=balanceAccounts(state);assert.equal(accounts.find((r)=>r.id==="a1").computed.balance,135500);assert.equal(accounts.find((r)=>r.id==="a2").computed.balance,6000);
  const intent=preview(state);assert.equal(intent.calculatedBalance,135500);assert.equal(intent.delta,-499.75);assert.equal(intent.statementBalance,135000.25);assert.ok(Object.isFrozen(intent));assert.ok(Object.isFrozen(intent.record));
  assert.throws(()=>{intent.delta=20;},TypeError);
  const plan=balancePlan(intent,state),saved=apply(state,plan),account=saved.items.find((row)=>row.id==="a1");
  assert.equal(accountBalance(account,saved.expenses,saved.items.filter((row)=>row.type==="debit_card")).balance,135000.25);
  assert.equal(account.openingBalance,50000);assert.equal(account._balanceRevision,1);
});

test("new adjustment preserves the exact native DueActions fields and records no payment execution",()=>{
  const state=fixture(),intent=preview(state,"136000"),plan=balancePlan(intent,state),change=plan.mutations.find((row)=>row.collection==="expenses");
  assert.equal(change.id,"web_balance_adjustment_operation_1");assert.equal(change.createOnly,true);
  for(const [name,value] of Object.entries({type:"ADJUSTMENT",title:"Balance matched to statement",amountInr:500,dateMillis:now,account:"HDFC Savings",accountId:"a1",category:"Adjustment",isDeleted:false,memberUid:"asha",createdAt:now}))assert.equal(change.data[name],value,name);
  assert.equal(change.private,false);assert.ok(!("paymentMethod" in change.data));assert.ok(!("isPaid" in change.data));
  const native=readFileSync(new URL("../../app/src/main/java/com/familyhub/app/ui/money/DueActions.kt",import.meta.url),"utf8").split("suspend fun reconcile")[1].split("fun cardOutstandingNote")[0];
  for(const field of ["type","title","amountInr","dateMillis","account","accountId","category","isDeleted","memberUid","createdAt"])assert.ok(native.includes(`"${field}"`));
  assert.ok(native.includes('"ADJUSTMENT"'));assert.ok(native.includes('"Balance matched to statement"'));
});

test("zero difference writes nothing, negative actual balances and paise are preserved",()=>{
  const state=fixture();assert.equal(balancePlan(preview(state,"135500.00"),state).mutations.length,0);
  const intent=preview(state,"-0.01"),saved=apply(state,balancePlan(intent,state));
  assert.equal(intent.delta,-135500.01);assert.equal(balanceAccounts(saved).find((row)=>row.id==="a1").computed.balance,-0.01);
  for(const value of ["", " ","1.001",Infinity,NaN,"1,000","1e2",true,null,"1000000000001"])assert.throws(()=>preview(state,value));
});

test("private and family accounts with colliding IDs never share ledger inputs or adjustments",()=>{
  const state=fixture();state.items.push({id:"a1",_private:true,type:"account",title:"Private bank",openingBalance:50});state.expenses.push({id:"t1",_private:true,type:"INCOME",amountInr:10,dateMillis:now,accountId:"a1"});
  const intent=preview(state,"70",{record:{id:"a1",private:true}}),plan=balancePlan(intent,state);
  assert.equal(intent.calculatedBalance,60);assert.equal(intent.delta,10);assert.ok(plan.reads.every((row)=>row.private));assert.ok(plan.mutations.every((row)=>row.private));
  const saved=apply(state,plan);assert.equal(balanceAccounts(saved).find((row)=>row.id==="a1"&&!row._private).computed.balance,135500);
  assert.equal(balanceAccounts(saved).find((row)=>row.id==="a1"&&row._private).computed.balance,70);
});

test("every captured balance source is a fresh transaction read",()=>{
  const state=fixture(),plan=balancePlan(preview(state),state),keys=new Set(plan.reads.map((r)=>`${r.collection}:${r.id}`));
  assert.ok(keys.has("items:a1"));assert.ok(keys.has("items:d1"));for(const row of state.expenses)assert.ok(keys.has("expenses:"+row.id));
  for(const change of plan.mutations)assert.ok(keys.has(`${change.collection}:${change.id}`));
});

test("changed amount, debit mapping, opening date or new visible transaction invalidates a preview",()=>{
  for(const change of [
    (s)=>{s.expenses[1].amountInr=3100;},(s)=>{s.items.find((r)=>r.id==="d1").accountId="a2";},
    (s)=>{s.items[0].openingDateMillis=at(2026,11,3);},(s)=>{s.expenses.push({id:"new",type:"EXPENSE",amountInr:5,dateMillis:now,accountId:"a1"});},
    (s)=>{s.expenses[0].isDeleted=true;},(s)=>{s.items[0].title="Renamed account";}
  ]){const state=fixture(),intent=preview(state);change(state);assert.throws(()=>balancePlan(intent,state),/changed after the preview/);}
});

test("fresh overlays detect removed records and transaction edits, preserving unrelated fields",()=>{
  const state=fixture(),intent=preview(state);state.items[0].futureAndroidField="keep";
  const fresh=withBalanceDocuments(state,[{collection:"expenses",id:"t2",private:false,data:{...state.expenses[1],amountInr:3200}}]);
  assert.throws(()=>balancePlan(intent,fresh),/changed/);assert.equal(fresh.items[0].futureAndroidField,"keep");
  assert.throws(()=>balancePlan(intent,withBalanceDocuments(state,[{collection:"items",id:"a1",private:false,data:null}])),/removed/);
});

test("stable operation ID makes retries idempotent and rejects altered payload reuse",()=>{
  const state=fixture(),intent=preview(state),saved=apply(state,balancePlan(intent,state));
  const retry=balancePlan(intent,saved);assert.equal(retry.alreadyRecorded,true);assert.equal(retry.mutations.length,0);
  assert.throws(()=>balancePlan({...intent,statementBalance:135000,delta:-500},saved),/reference was already used/);
  const account=saved.items.find((r)=>r.id==="a1");account.title="Later rename";assert.equal(balancePlan(intent,saved).alreadyRecorded,true);
});

test("two web previews serialize through the account revision",()=>{
  const state=fixture(),one=preview(state),two=preview(state,"135000.25",{operationId:"adjustment_operation_2"}),saved=apply(state,balancePlan(one,state));
  assert.throws(()=>balancePlan(two,saved),/changed/);assert.equal(saved.expenses.filter((r)=>r.type==="ADJUSTMENT").length,1);
});

test("owner, family, scope, dates and source limits fail closed without a partial adjustment",()=>{
  const state=fixture(),intent=preview(state);
  assert.throws(()=>balancePlan(intent,{...state,user:{uid:"ravi"}}),/changed/);assert.throws(()=>balancePlan(intent,{...state,familyId:"another"}),/changed/);
  assert.throws(()=>preview(state,100,{record:{id:"a1",private:"false"}}));assert.throws(()=>preview(state,100,{at:at(2026,10,1)}),/opening date/);
  assert.throws(()=>preview({...state,familyId:""}),/Choose a family/);
  state.expenses=Array.from({length:BALANCE_MAX_SOURCES},(_,i)=>({id:"t"+i,type:"EXPENSE",amountInr:1,dateMillis:now,accountId:"a1"}));
  assert.throws(()=>preview(state),/no partial balance/);
});

test("history includes incoming transfers and linked debit expenses without private collisions",()=>{
  const state=fixture(),bank=balanceHistory(state,{id:"a1",private:false}),cash=balanceHistory(state,{id:"a2",private:false});
  assert.ok(bank.some((r)=>r.id==="t7"));assert.ok(!bank.some((r)=>r.id==="t11"));assert.deepEqual(cash.map((r)=>r.id),["t6"]);
});
