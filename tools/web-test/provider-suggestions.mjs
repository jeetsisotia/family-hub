import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeProviderSuggestionDocument, sanitizeProviderSuggestions, providerSearchUrl, renderProviderSuggestions, providerSuggestionsSupported } from "../../web/provider-suggestions.mjs";

const text = (textContent) => ({ nodeType:3, textContent });
const el = (localName, attributes = {}, ...childNodes) => ({ nodeType:1,localName,attributes:Object.entries(attributes).map(([name,value])=>({name,value})),childNodes,textContent:childNodes.map((node)=>node.textContent).join(""),getAttribute(name){return attributes[name]??null;} });
const doc = (...nodes) => ({ head:{childNodes:[]},body:{childNodes:nodes} });
const search = (extra={}) => el("a", { href:"https://www.google.com/search?q=picnic",...extra },text("Picnic & weather"));

test("suggestions retain only HTTPS Google Search links, with new-window isolation", () => {
  assert.equal(providerSearchUrl("https://www.google.com/search?q=picnic"),"https://www.google.com/search?q=picnic");
  for(const href of ["javascript:alert(1)","data:text/html,bad","http://google.com/search?q=a","https://google.com.evil.example/search?q=a","https://wwwXgoogle.com/search?q=a","https://evil.example/https://www.google.com/search?q=a","https://u:p@google.com/search?q=a","https://google.com:8443/search?q=a","https://google.com/url?q=evil","https://google.com/search","https://example.org/search?q=a"]) assert.equal(providerSearchUrl(href),"");
  const html = sanitizeProviderSuggestionDocument(doc(search({onclick:"alert(1)",target:"_self",ping:"https://evil.example",download:"bad"})));
  assert.match(html,/target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"/); assert.ok(!/onclick|ping|download|_self/.test(html)); assert.match(html,/Picnic &amp; weather/);
});

test("script, onerror, javascript links, iframe, meta refresh, forms and resource nodes are removed", () => {
  const hostile = doc(el("script",{src:"https://evil.example"},text("steal()")),el("iframe",{src:"https://evil.example"}),el("meta",{"http-equiv":"refresh",content:"0;url=https://evil.example"}),el("form",{action:"https://evil.example"},el("input",{value:"secret"})),el("img",{src:"https://evil.example",onerror:"steal()"}),el("a",{href:"javascript:steal()"},text("bad link")),el("svg",{},el("foreignObject",{},el("script",{},text("steal()"))),el("use",{href:"https://evil.example/svg"})),search({onmouseover:"steal()"}));
  const html = sanitizeProviderSuggestionDocument(hostile);
  for(const forbidden of ["script","onerror","javascript:","iframe","meta","form","steal()","evil.example","onmouseover"]) assert.ok(!html.toLowerCase().includes(forbidden), forbidden);
  const links = [...html.matchAll(/\bhref="([^"]*)"/g)].map(([, href]) => new URL(href).href);
  assert.deepEqual(links, ["https://www.google.com/search?q=picnic"]);
});

test("safe styles/SVG survive while resource CSS and escape obfuscation are removed", () => {
  const allowed = el("style",{},text(".chip{display:flex;color:#123}@media (prefers-color-scheme:dark){.chip{color:#fff}}"));
  const hostile = ["@import 'https://evil.example';", ".a{background:u/**/rl(https://evil.example)}", ".a{background:u\\72l(https://evil.example)}", ".a{behavior:expression(alert(1))}"];
  const html = sanitizeProviderSuggestionDocument(doc(allowed,...hostile.map((css)=>el("style",{},text(css))),el("svg",{viewBox:"0 0 24 24",onload:"alert(1)"},el("path",{d:"M1 2L3 4",fill:"currentColor"})),search({style:"background:url(https://evil.example)"})));
  assert.match(html,/prefers-color-scheme/); assert.match(html,/viewBox="0 0 24 24"/); assert.match(html,/fill="currentColor"/);
  assert.ok(!/evil|expression|onload|\\72/.test(html));
});

test("unsafe-only or oversized suggestion documents fail closed", () => {
  assert.throws(()=>sanitizeProviderSuggestionDocument(doc(el("a",{href:"javascript:alert(1)"},text("No")))),/No safe/);
  let nested=search(); for(let i=0;i<40;i++)nested=el("div",{},nested);
  assert.throws(()=>sanitizeProviderSuggestionDocument(doc(nested)),/too large/);
  assert.throws(()=>sanitizeProviderSuggestions("x".repeat(64001)),/safely/);
  assert.equal(providerSuggestionsSupported({}),false);
});

test("renderer isolates sanitized HTML in a no-script/no-same-origin sandbox and strict CSP", () => {
  const frames=[], container={children:[],replaceChildren(...children){this.children=children;for(const child of children)child.parentNode=this;},removeChild(child){this.children=this.children.filter((entry)=>entry!==child);child.parentNode=null;}};
  let parsed="";
  const environment={document:{createElement(tag){if(tag==="template")return{content:{childNodes:[]},set innerHTML(html){parsed=html;this.content.childNodes=[search(),el("script",{},text("steal()"))];}};assert.equal(tag,"iframe");const frame={srcdoc:"",style:{},attrs:{},setAttribute(name,value){this.attrs[name]=value;}};frames.push(frame);return frame;}}};
  const result=renderProviderSuggestions(container,{html:'<script>steal()</script><a href="https://www.google.com/search?q=picnic">Picnic</a>'},{environment});
  assert.equal(result.required,true);assert.equal(result.rendered,true);assert.ok(parsed.includes("<script>"));
  const frame=container.children[0];assert.equal(frame.attrs.sandbox,"allow-popups allow-popups-to-escape-sandbox");
  assert.equal(container.children.length,1);assert.ok("srcdoc" in frame,"the parsed template is never attached to the live target");
  assert.ok(!/allow-scripts|allow-same-origin|allow-forms/.test(frame.attrs.sandbox));assert.match(frame.srcdoc,/default-src 'none'/);assert.match(frame.srcdoc,/form-action 'none'/);assert.match(frame.srcdoc,/img-src 'none'/);assert.ok(!frame.srcdoc.includes("steal()"));
  result.destroy();assert.equal(container.children.length,0);
  const failed=renderProviderSuggestions(container,{html:"unsafe"},{environment:{}});assert.equal(failed.required,true);assert.equal(failed.rendered,false);
});
