import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import {asciiDigits} from "../src/lib/registration-state.mjs";

function nestedFunction(path, name) {
  const source=ts.createSourceFile(path,readFileSync(new URL(path,import.meta.url),"utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  let found;
  function visit(node) {
    if(ts.isFunctionDeclaration(node)&&node.name?.text===name)found=node.getText(source);
    if(ts.isVariableDeclaration(node)&&node.name.getText(source)===name&&node.initializer)found="const "+name+"="+node.initializer.getText(source)+";";
    ts.forEachChild(node,visit);
  }
  visit(source);
  assert.ok(found, "Expected the page action to exist");
  return ts.transpileModule(found,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
}

async function receipt(overrides={}) {
  let html="";
  const popup={closed:false,document:{write(value){html+=value},open(){html=""},close(){}},focus(){},print(){}};
  const payload={business:"QA cafe",order_number:1,items:[{name:"QA tea",quantity:"1",line_total:"1000"}],subtotal:"1000",discount_total:"0",tax_total:"105",tax_label:"مالیات",service_charge_total:"50",service_label:"حق سرویس",delivery_fee_total:"0",grand_total:"1155",template:{show_tax:true,show_service_charge:true},...overrides};
  await vm.runInNewContext(nestedFunction("../src/app/orders/page.tsx","printReceipt")+"\nprintReceipt(1);",{window:{open(){return popup}},api:async()=>payload,setMsg(){},console});
  return html;
}

test("browser receipt itemizes nonzero tax and service from the saved order",async()=>{
  const html=await receipt();
  assert.ok(html.includes("مالیات")&&html.includes("۱۰۵"));
  assert.ok(html.includes("حق سرویس")&&html.includes("۵۰"));
  assert.ok(html.includes("۱٬۱۵۵"));
});

test("browser delivery receipt explains the delivery fee",async()=>{
  const html=await receipt({tax_total:"0",service_charge_total:"0",delivery_fee_total:"500",grand_total:"1500"});
  assert.ok(html.includes("هزینه ارسال")&&html.includes("۵۰۰"));
});

test("receipt honors hidden fiscal rows and escapes business text",async()=>{
  const html=await receipt({business:"<script>alert(1)</script>",template:{show_tax:false,show_service_charge:false}});
  assert.ok(!html.includes("مالیات")&&!html.includes("حق سرویس"));
  assert.ok(html.includes("&lt;script&gt;")&&!html.includes("<script>"));
});

for(const [input,want] of [["۰","0"],["٥٠٠٬٠٠٠","500000"]]){
  test("daily close sends normalized cash: "+input,async()=>{
    const bodies=[];
    const messages=[];
    await vm.runInNewContext(nestedFunction("../src/app/daily-close/page.tsx","close")+"\nclose();",{
      counted:input,branch:"2",asciiDigits,
      setMessage(value){messages.push(value)},setBusy(){},setDialog(){},
      api:async(path,options)=>{bodies.push(JSON.parse(options.body));return{cash_difference:0}},
      money:value=>String(value),load:async()=>{}
    });
    assert.equal(bodies.length,1,messages.join(" "));
    assert.equal(bodies[0].counted_cash,want);
  });
}
