import test from "node:test";
import assert from "node:assert/strict";
import {action} from "./helpers/page-actions.mjs";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";

test("audit create, update and reservation completion have distinct readable labels",()=>{
 const exports={};
 const source=readFileSync(new URL("../src/lib/i18n.ts",import.meta.url),"utf8");
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
 const codes=["CONFIG_CREATED","CONFIG_UPDATED","RESERVATION_COMPLETED"];
 const labels=codes.map(code=>exports.label(code));
 assert.equal(new Set(labels).size,3);
 assert.ok(labels.every(value=>/[\u0600-\u06ff]/.test(value)));
});

const online="src/app/online-ordering/page.tsx";
test("table QR uses the menu belonging to that table's branch",async()=>{
 let copied;
 await action(online,"qr",{settings:[{branch:1,public_slug:"first"},{branch:2,public_slug:"second"}],api:async()=>({token:"qa-token"}),location:{origin:"https://example.test"},navigator:{clipboard:{writeText:async value=>{copied=value}}},setMessage(){}},'{id:5,branch:2,number:"QA"}');
 assert.equal(copied,"https://example.test/menu/second?table=qa-token");
});

test("QR for a branch without a menu is rejected before creating a token",async()=>{
 let called=false;const messages=[];
 await action(online,"qr",{settings:[{branch:1,public_slug:"first"}],api:async()=>{called=true;return{token:"qa-token"}},location:{origin:"https://example.test"},navigator:{clipboard:{writeText:async()=>{}}},setMessage:value=>messages.push(value)},'{id:5,branch:2,number:"QA"}');
 assert.equal(called,false);assert.ok(messages.at(-1).includes("شعبه"));
});

test("unavailable clipboard never reports that a QR link was copied",async()=>{
 let called=false;const messages=[];
 await action(online,"qr",{settings:[{branch:2,public_slug:"second"}],api:async()=>{called=true;return{token:"qa-token"}},location:{origin:"https://example.test"},navigator:{},setMessage:value=>messages.push(value)},'{id:5,branch:2,number:"QA"}');
 assert.equal(called,false);assert.ok(!messages.at(-1).includes("کپی شد"));
});

test("cancelling the void reason stops before confirmation or API",async()=>{
 let confirmed=false,called=false;
 await action("src/app/orders/page.tsx","voidOrder",{prompt:()=>null,confirm:()=>{confirmed=true;return true},callWithOverride:async()=>{called=true},setMsg(){},load:async()=>{}},"5");
 assert.equal(confirmed,false);assert.equal(called,false);
});

test("declining the void confirmation does not change the order",async()=>{
 let called=false;
 await action("src/app/orders/page.tsx","voidOrder",{prompt:()=>"QA reason",confirm:()=>false,callWithOverride:async()=>{called=true},setMsg(){},load:async()=>{}},"5");
 assert.equal(called,false);
});

test("confirmed void sends the entered reason",async()=>{
 let body;
 await action("src/app/orders/page.tsx","voidOrder",{prompt:()=>"QA reason",confirm:()=>true,callWithOverride:async(path,permission,data)=>{body=data},setMsg(){},load:async()=>{}},"5");
 assert.equal(body.reason,"QA reason");
});
