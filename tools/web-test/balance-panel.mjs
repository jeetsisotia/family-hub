import assert from "node:assert/strict";
import test from "node:test";
import {mountBalancePanel} from "../../web/balance-panel.mjs";
const tick=()=>new Promise((resolve)=>setImmediate(resolve));
function harness(t){
  const nodes=new Map(),node=(name)=>{if(!nodes.has(name))nodes.set(name,{value:"",innerHTML:"",textContent:"",checked:false,disabled:false,open:false,dataset:{},handlers:new Map(),classList:{add(){},remove(){},toggle(){}},addEventListener(event,handler){this.handlers.set(event,handler);},removeEventListener(event){this.handlers.delete(event);},replaceChildren(){this.innerHTML="";}});return nodes.get(name);};
  const container=node("container");container.querySelector=(selector)=>node(selector.match(/"([^"]+)"/)?.[1]);
  const state={user:{uid:"asha",name:"Asha"},familyId:"family",space:"all",epoch:1,now:Date.now(),items:[{id:"same",type:"account",title:"Bank",openingBalance:50}],expenses:[]},intents=[];
  const adapter={getState:()=>state,captureScope:()=>({uid:state.user.uid,familyId:state.familyId,epoch:state.epoch}),assertScope(scope){if(!scope||scope.uid!==state.user.uid||scope.familyId!==state.familyId||scope.epoch!==state.epoch)throw new Error("Scope changed");},canWrite:()=>true,async commitIntent(intent,scope){intents.push({intent,scope});return{result:"Recorded"};}};
  const panel=mountBalancePanel(container,adapter);t.after(()=>panel.destroy());
  const fire=(name,event="click")=>node(name).handlers.get(event)({preventDefault(){}}),preview=()=>{node("actual").value="45";fire("form","submit");node("confirm").checked=true;fire("confirm","change");};
  return{node,state,panel,adapter,intents,fire,preview};
}
test("a checked preview is required before matching a balance",async(t)=>{const h=harness(t);h.node("actual").value="45";h.fire("form","submit");await h.fire("save");assert.equal(h.intents.length,0);h.node("confirm").checked=true;h.fire("confirm","change");await h.fire("save");assert.equal(h.intents.length,1);assert.equal(h.intents[0].intent.delta,-5);});
test("changing typed amount invalidates the old immutable preview",async(t)=>{const h=harness(t);h.preview();h.node("actual").value="5";h.fire("actual","input");await h.fire("save");assert.equal(h.intents.length,0);});
test("old-view balance save cannot affect a colliding account in another family",async(t)=>{const h=harness(t);h.preview();h.state.familyId="another";h.state.epoch++;await h.fire("save");assert.equal(h.intents.length,0);});
test("same-ID scope changes clear previews and repopulate select options",async(t)=>{const h=harness(t);h.preview();h.state.epoch++;h.panel.render();assert.equal(h.node("confirm").checked,false);assert.equal(h.node("actual").value,"");assert.match(h.node("account").innerHTML,/Bank/);await h.fire("save");assert.equal(h.intents.length,0);});
test("late save completion cannot clear the next account's typed balance",async(t)=>{const h=harness(t);let resolve;h.adapter.commitIntent=(intent,scope)=>{h.intents.push({intent,scope});return new Promise((done)=>{resolve=done;});};h.preview();const saving=h.fire("save");assert.equal(h.intents.length,1);h.state.user={uid:"ravi",name:"Ravi"};h.state.epoch++;h.panel.render();h.node("actual").value="99";resolve({result:"Asha saved"});await saving;await tick();assert.equal(h.node("actual").value,"99");assert.notEqual(h.node("status").textContent,"Asha saved");});
