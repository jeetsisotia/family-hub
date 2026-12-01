import { balanceAccounts, balanceHistory, balancePreview, balancePlan } from "./balance-tools.mjs";

const esc=(value)=>String(value??"").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const inr=(value)=>Number(value).toLocaleString("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2});
const keyFor=(state)=>JSON.stringify([state.user?.uid||"",state.familyId||"",state.space||"all"]);
const rowKey=(row)=>`${row._private?"private":"family"}:${row.id}`;

/** Adapter: getState,captureScope,assertScope,canWrite(private,'account'),
 * commitIntent(intent,scope), optional openTransaction(row). Commit using
 * balancePlan/withBalanceDocuments and fresh ['items','expenses'] collections. */
export function mountBalancePanel(container,adapter){
  if(!container||!["getState","captureScope","assertScope","canWrite","commitIntent"].every((key)=>typeof adapter?.[key]==="function"))throw new Error("Balance matching requires scoped account adapters.");
  container.dataset.balancePanel="";
  container.innerHTML=`<style>[data-balance-panel] .balance-form{display:grid;gap:12px}[data-balance-panel] .balance-form label{display:grid;gap:5px}[data-balance-panel] input,[data-balance-panel] select{width:100%;min-width:0}[data-balance-panel] .balance-preview{border:1px solid var(--line);border-radius:12px;padding:14px}[data-balance-panel] .balance-value{font-weight:700;font-size:1.35rem;font-variant-numeric:tabular-nums}[data-balance-panel] .balance-actions{display:flex;flex-wrap:wrap;gap:8px}[data-balance-panel] .balance-history li{display:flex;gap:12px;align-items:center;justify-content:space-between}[data-balance-panel] .balance-history button{text-align:left;white-space:normal;overflow-wrap:anywhere}</style>
  <article class="card"><div class="eyebrow">Keep your records aligned</div><h3>Match a statement balance</h3><p class="small muted">Compare an account's saved transactions with a balance you enter from your bank statement or app. A signed adjustment records the difference; it is excluded from spending and income totals.</p><p class="small" data-b="status" role="status" aria-live="polite"></p>
  <form class="balance-form" data-b="form"><label class="small">Account<select data-b="account"></select></label><div data-b="summary"></div><label class="small">Balance on your statement (₹)<input data-b="actual" type="number" step="0.01" inputmode="decimal" min="-1000000000000" max="1000000000000" required placeholder="Enter the balance you checked"></label><button class="btn" type="submit" data-b="preview">Review adjustment</button></form>
  <section class="balance-preview hidden" data-b="review" aria-label="Adjustment preview"><div data-b="details"></div><p class="small muted">This updates Sarah AI bookkeeping only. It does not connect to a bank, transfer money or replace transactions. Avoid importing transactions at the same time, then check the resulting balance.</p><label class="small"><input data-b="confirm" type="checkbox" style="width:auto"> I checked the account, statement balance and signed difference.</label><div class="balance-actions"><button class="btn primary" data-b="save" type="button">Record this adjustment</button><button class="btn" data-b="cancel" type="button">Cancel</button></div></section>
  <details data-b="history"><summary>Recent account entries</summary><ul class="list balance-history" data-b="historyList"></ul><p class="small muted">Latest 150 linked records, including transfers and adjustments. An unpaid bill can appear in the history before it changes the account balance.</p></details></article>`;
  const $=(name)=>container.querySelector(`[data-b="${name}"]`),handlers=[];
  let context="",viewScope=null,revision=0,disposed=false,busy=false,draft=null,accounts=new Map(),historyRows=new Map();
  const listen=(node,event,handler)=>{node.addEventListener(event,handler);handlers.push([node,event,handler]);};
  const say=(message)=>{$("status").textContent=message||"";};
  const allowed=(record)=>!!record&&adapter.canWrite(record._private===true,"account");
  function assertView(){if(disposed||!viewScope||context!==keyFor(adapter.getState()))throw new Error("The account, family or space changed. Review the balance again.");adapter.assertScope(viewScope);}
  function clearPreview(){draft=null;$("confirm").checked=false;$("review").classList.add("hidden");$("details").replaceChildren();$("save").disabled=true;}
  function reset(){revision++;context="";viewScope=null;busy=false;accounts.clear();historyRows.clear();clearPreview();$("actual").value="";$("account").replaceChildren();$("account").value="";delete $("account").dataset.options;$("summary").replaceChildren();$("historyList").replaceChildren();$("history").open=false;say("");}
  function current(scope,version){try{adapter.assertScope(scope);return !disposed&&version===revision&&context===keyFor(adapter.getState());}catch{return false;}}
  function renderHistory(state,record){historyRows.clear();const rows=record?balanceHistory(state,{id:record.id,private:!!record._private}):[];
    $("historyList").innerHTML=rows.map((row,index)=>{historyRows.set(String(index),row);const date=Number.isFinite(row.dateMillis)?new Date(row.dateMillis).toLocaleDateString():"No date",title=esc(row.title||row.type||"Entry");return `<li><div>${adapter.openTransaction?`<button class="btn" type="button" data-balance-history="${index}">${title}</button>`:`<b>${title}</b>`}<div class="small muted">${esc(date)} · ${esc(row.type||"EXPENSE")}</div></div><span>${inr(Number(row.amountInr)||0)}</span></li>`;}).join("")||'<li class="muted small">No linked records in this space.</li>';
  }
  function render(){
    if(disposed)return;const state=adapter.getState(),next=keyFor(state);let changed=context&&next!==context;if(viewScope){try{adapter.assertScope(viewScope);}catch{changed=true;}}if(changed)reset();context=next;viewScope=adapter.captureScope();
    let rows=[];try{rows=balanceAccounts(state);}catch(error){say(error.message);}accounts=new Map(rows.map((row)=>[rowKey(row),row]));
    const selected=$("account").value,options=rows.map((row)=>`<option value="${esc(rowKey(row))}">${esc(row.title||"Account")} · ${row._private?"Personal":"Family"}</option>`).join("");
    if($("account").dataset.options!==options){$("account").innerHTML=options;$("account").dataset.options=options;$("account").value=accounts.has(selected)?selected:rows.length?rowKey(rows[0]):"";}
    const account=accounts.get($("account").value);$("account").disabled=busy||!rows.length;$("actual").disabled=busy||!allowed(account);$("preview").disabled=busy||!allowed(account);
    $("summary").innerHTML=account?`<p class="small muted">Sarah AI recorded balance</p><div class="balance-value">${inr(account.computed.balance)}</div><p class="small muted">Opening ${inr(account.computed.opening)} · money in ${inr(account.computed.moneyIn)} · money out ${inr(account.computed.moneyOut)}. Includes saved entries from the opening date, including future-dated entries.</p>`:'<p class="small muted">Add an account in Money to compare a saved balance.</p>';
    if(draft&&!busy){try{balancePlan(draft,state);}catch{clearPreview();say("The recorded balance changed. Review a fresh adjustment before saving.");}}
    $("save").disabled=busy||!draft||draft.delta===0||!$("confirm").checked||!allowed(account);$("cancel").disabled=busy;
    if($("history").open)renderHistory(state,account);
  }
  listen($("form"),"submit",(event)=>{event.preventDefault();try{assertView();const account=accounts.get($("account").value);if(!allowed(account))throw new Error("You have view access to this account.");const id=globalThis.crypto?.randomUUID?.();if(!id)throw new Error("This browser cannot create a safe adjustment reference.");draft=balancePreview(adapter.getState(),{record:{id:account.id,private:!!account._private},statementBalance:$("actual").value,operationId:id});$("confirm").checked=false;$("review").classList.remove("hidden");$("details").innerHTML=`<p><b>${esc(account.title||"Account")}</b> · ${account._private?"Personal":"Family"}</p><p>Recorded: <b>${inr(draft.calculatedBalance)}</b> → statement: <b>${inr(draft.statementBalance)}</b></p><p class="balance-value">${draft.delta>0?"+":""}${inr(draft.delta)} adjustment</p><p class="small muted">${esc(new Date(draft.dateMillis).toLocaleString())} · ${draft.sourceCount} source records checked.</p>${draft.delta===0?'<p class="small">These balances already match. Nothing needs saving.</p>':""}`;say("");render();}catch(error){clearPreview();say(error.message);}});
  listen($("actual"),"input",()=>{clearPreview();});
  listen($("account"),"change",()=>{try{assertView();clearPreview();$("actual").value="";render();}catch(error){reset();say(error.message);}});
  listen($("confirm"),"change",()=>{try{assertView();render();}catch(error){clearPreview();say(error.message);}});
  listen($("cancel"),"click",()=>{if(!busy)clearPreview();});
  listen($("history"),"toggle",()=>{if($("history").open){try{assertView();renderHistory(adapter.getState(),accounts.get($("account").value));}catch(error){say(error.message);}}});
  listen(container,"click",(event)=>{const button=event.target.closest?.("[data-balance-history]");if(button){try{assertView();const row=historyRows.get(button.dataset.balanceHistory);if(row)adapter.openTransaction?.(row);}catch(error){say(error.message);}}});
  listen($("save"),"click",async()=>{
    if(busy||!draft)return;const intent=draft,scope=viewScope,version=revision;
    try{assertView();if(!$("confirm").checked||!adapter.canWrite(intent.record.private,"account"))throw new Error("Confirm the checked adjustment before saving.");balancePlan(intent,adapter.getState());busy=true;render();if(version!==revision)throw new Error("The account changed. Review the adjustment again.");adapter.assertScope(scope);const result=await adapter.commitIntent(intent,scope);if(!current(scope,version))return;clearPreview();$("actual").value="";say(result.result||"Statement adjustment recorded.");}
    catch(error){if(current(scope,version))say(error.message);}
    finally{if(current(scope,version)){busy=false;render();}}
  });
  function destroy(){if(disposed)return;reset();disposed=true;for(const[node,event,handler]of handlers)node.removeEventListener(event,handler);container.replaceChildren();}
  render();return{render,reset,show:render,destroy};
}
