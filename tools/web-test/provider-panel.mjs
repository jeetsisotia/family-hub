import assert from "node:assert/strict";
import test from "node:test";
import { createProviderService } from "../../web/provider-tools.mjs";
import { mountProviderPanel } from "../../web/provider-panel.mjs";

function harness(t, makeCredential) {
  const nodes=new Map(), node=(name)=>{
    if(!nodes.has(name)) nodes.set(name,{value:"",textContent:"",innerHTML:"",checked:false,disabled:false,dataset:{},handlers:new Map(),addEventListener(event,handler){this.handlers.set(event,handler);},removeEventListener(event){this.handlers.delete(event);},replaceChildren(){this.innerHTML="";},setAttribute(){}});
    return nodes.get(name);
  };
  const container=node("container");container.querySelector=(selector)=>node(selector.match(/"([^"]+)"/)?.[1]);
  const state={user:{uid:"asha",displayName:"Asha"},familyId:"family-a",family:{name:"Asha family"},epoch:1},calls=[];
  const adapter={getState:()=>state,captureScope:()=>({uid:state.user.uid,familyId:state.familyId,epoch:state.epoch}),assertScope(scope){if(scope.uid!==state.user.uid||scope.familyId!==state.familyId||scope.epoch!==state.epoch)throw new Error("Scope changed");},fetch:async(...args)=>{calls.push(args);throw new Error("Unexpected request");}};
  if (makeCredential) adapter.geminiCredential = makeCredential(state);
  const service=createProviderService(adapter), panel=mountProviderPanel(container,{...adapter,service});t.after(()=>panel.destroy());
  const fire=(name,event="click")=>node(name).handlers.get(event)({preventDefault(){}});
  return{state,node,service,panel,calls,fire};
}

test("connect/settings never call providers and password input is erased immediately", async (t)=>{
  const h=harness(t);h.node("key").value="synthetic_key";await h.fire("keyForm","submit");
  assert.equal(h.calls.length,0);assert.equal(h.node("key").value,"");assert.deepEqual(h.service.getConfiguration().connected,["gemini"]);assert.deepEqual(h.service.getConfiguration().consents.gemini,[]);
  h.node("consent-chat").checked=true;h.fire("settingsForm","submit");assert.deepEqual(h.service.getConfiguration().consents.gemini,["chat"]);assert.equal(h.calls.length,0);
});
test("old-view key submission cannot bind a secret to the next account or family",async (t)=>{
  const h=harness(t);h.node("key").value="asha_key";h.state.familyId="family-b";h.state.epoch++;await h.fire("keyForm","submit");
  assert.equal(h.node("key").value,"");assert.deepEqual(h.service.getConfiguration().connected,[]);assert.equal(h.calls.length,0);
});
test("permission epoch change before render prevents stale consent/routing saves",(t)=>{
  const h=harness(t);h.node("consent-health").checked=true;h.state.epoch++;h.fire("settingsForm","submit");
  assert.deepEqual(h.service.getConfiguration().consents.gemini,[]);
});
test("teardown clears passwords, consent, connected provider names and account text",(t)=>{
  const h=harness(t);h.service.setKey("gemini","synthetic_key");h.service.configure({consents:{gemini:["chat","health"]}});h.panel.render();h.node("key").value="unfinished_secret";h.panel.reset();
  assert.equal(h.node("key").value,"");assert.equal(h.node("consent-health").checked,false);assert.equal(h.node("summary").innerHTML,"");assert.equal(h.node("account").textContent,"");assert.deepEqual(h.service.getConfiguration().connected,[]);
});

test("provider form binds confirmation to the entered key and cannot transfer a checkbox to a replacement", async (t) => {
  const h = harness(t); h.node("key").value = "first_key"; h.fire("key", "input");
  h.node("freeTierConfirmed").checked = true; await h.fire("freeTierConfirmed", "change");
  h.node("key").value = "replacement_without_input_event";
  await h.fire("keyForm", "submit");
  assert.deepEqual(h.service.getConfiguration().ready, []);
  assert.equal(h.service.getConfiguration().confirmed.gemini, false);
  h.node("freeTierConfirmed").checked = true; await h.fire("freeTierConfirmed", "change");
  assert.equal(h.service.getConfiguration().confirmed.gemini, true);
  h.node("freeTierConfirmed").checked = false; await h.fire("freeTierConfirmed", "change");
  assert.equal(h.service.getConfiguration().confirmed.gemini, false);
  assert.equal(h.calls.length, 0);
});

test("an old explicit Gemini vault save cannot clear or confirm a new account's form", async (t) => {
  const records = new Map(); let release;
  const gate = new Promise(resolve => { release = resolve; });
  const h = harness(t, state => ({
    capture: () => records.get(state.user.uid) || { key: "", freeTierConfirmed: false, revision: "" },
    async save(key, confirmed, scope) { await gate; records.set(scope.uid, { key, freeTierConfirmed: confirmed, revision: "saved-1" }); },
    async verify() { return true; }, pause() {}
  }));
  assert.match(h.node("storage").textContent, /encrypted browser vault/);
  assert.match(h.node("saveKey").textContent, /Save encrypted/);
  h.node("key").value = "asha_synthetic_key"; h.fire("key", "input");
  h.node("freeTierConfirmed").checked = true; await h.fire("freeTierConfirmed", "change");
  const saving = h.fire("keyForm", "submit");
  assert.equal(h.node("key").value, "", "the initiating password leaves the form before the save awaits");
  h.state.user = { uid: "ravi", displayName: "Ravi" }; h.state.epoch++; h.panel.render();
  h.node("key").value = "ravi_new_draft"; h.fire("key", "input");
  release(); await saving;
  assert.equal(records.get("asha").key, "asha_synthetic_key");
  assert.equal(records.has("ravi"), false);
  assert.equal(h.node("key").value, "ravi_new_draft");
  assert.equal(h.node("freeTierConfirmed").checked, false);
  assert.deepEqual(h.service.getConfiguration().connected, []);
  assert.equal(h.calls.length, 0);
});
