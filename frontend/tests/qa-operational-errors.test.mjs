import test from "node:test";
import assert from "node:assert/strict";
import {action,renderPage} from "./helpers/page-actions.mjs";

const publicPath="src/app/menu/[slug]/page.tsx";
test("a loaded public menu renders its error message accessibly",()=>{
 const html=renderPage(publicPath,{0:{branch:{name:"QA"},settings:{},categories:[],delivery_zones:[]},5:"سفارش ثبت نشد"});
 assert.ok(html.includes("سفارش ثبت نشد"));
 assert.ok(html.includes('role="alert"'));
});

test("public order errors stay in the visible fixed checkout tray",()=>{
 const html=renderPage(publicPath,{0:{branch:{name:"QA"},settings:{},categories:[],delivery_zones:[]},5:"سفارش ثبت نشد"});
 const tray=html.indexOf('class="fixed bottom-0');
 assert.ok(tray>=0);
 assert.ok(html.indexOf('role="alert"',tray)>tray);
});

for(const [name,fetch] of [
 ["network failure",async()=>{throw Error("Failed to fetch")}],
 ["non-JSON server error",async()=>({ok:false,json:async()=>{throw SyntaxError("Unexpected token <")}})],
 ["English backend error",async()=>({ok:false,json:async()=>({detail:"Ordering is disabled"})})],
])test("public checkout shows a Persian error on "+name,async()=>{
 const messages=[];
 await assert.doesNotReject(action(publicPath,"submit",{
  items:()=>[{product:1,quantity:1}],key:{current:"qa-key"},tableToken:"",orderType:"TAKEAWAY",zone:"",address:"",name:"QA",phone:"",API:"https://example.test/api/v1",slug:"qa",fetch,
  setMsg:value=>messages.push(value),setResult(){},setCart(){},subscribePush:async()=>{},
 }));
 assert.match(messages.at(-1),/[\u0600-\u06ff]/);
 assert.ok(!messages.at(-1).includes("Ordering is disabled"));
});

test("table close errors are shown instead of escaping the action",async()=>{
 const messages=[];
 await assert.doesNotReject(action("src/app/tables/page.tsx","toggle",{api:async()=>{throw Error("سفارش باز وجود دارد")},load:async()=>{},setMsg:value=>messages.push(value),setBusy(){},busy:false},'{id:1,status:"OCCUPIED"}'));
 assert.equal(messages.at(-1),"سفارش باز وجود دارد");
});

for(const [path,entity] of [["inventory-control","item"],["lot-count","lot"]]){
 function context(overrides={}){
  const rows=[{id:1,branch:2},{id:2,branch:3}];
  return {items:rows,lots:rows,values:{1:"۲٫۵",2:"99"},title:"QA",branch:"2",busy:false,setBusy(){},setValues(){},setMsg(){},load:async()=>{},...overrides};
 }
 test(path+" submits only the selected branch and normalizes quantity",async()=>{
  const requests=[];
  await action("src/app/"+path+"/page.tsx","create",context({api:async(path,options)=>{requests.push(JSON.parse(options.body));return{id:1}}}));
  assert.equal(requests[0].branch,2);
  assert.deepEqual(requests[0].lines,[{[entity]:1,counted_quantity:2.5}]);
 });
 test(path+" reports create failure and preserves entered values",async()=>{
  const messages=[];let cleared=false;
  await assert.doesNotReject(action("src/app/"+path+"/page.tsx","create",context({api:async()=>{throw Error("شعبه معتبر نیست")},setMsg:value=>messages.push(value),setValues(){cleared=true}})));
  assert.equal(messages.at(-1),"شعبه معتبر نیست");assert.equal(cleared,false);
 });
 test(path+" requires an explicit branch before writing",async()=>{
  let called=false;
  await action("src/app/"+path+"/page.tsx","create",context({branch:"",api:async()=>{called=true;return{id:1}}}));
  assert.equal(called,false);
 });
}

test("daily close submits the explicitly selected branch",async()=>{
 let body;
 await action("src/app/daily-close/page.tsx","close",{counted:"۰",branch:"2",setMessage(){},setBusy(){},setDialog(){},money:String,load:async()=>{},api:async(path,options)=>{body=JSON.parse(options.body);return{cash_difference:0}}});
 assert.equal(body.branch,2);
});
