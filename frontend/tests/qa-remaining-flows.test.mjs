import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {action} from './helpers/page-actions.mjs';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../src/lib/i18n.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports});
test('production domain error preserves Latin material name and stock amounts',()=>{
 const msg=exports.userMessage({code:'production_stock_shortage',item_name:'QA-Flour',required:'200',available:'100'},409);
 assert.match(msg,/QA-Flour/);assert.match(msg,/۲۰۰|200/);assert.match(msg,/۱۰۰|100/);assert.match(msg,/موجودی/);
});
test('manual discount denial explains manager approval',()=>{
 assert.match(exports.userMessage({code:'manager_approval_required',detail:'Preview PIN required'},403),/تأیید مدیر/);
});
test('unrecognized technical details remain hidden',()=>{
 assert.doesNotMatch(exports.userMessage({detail:'Traceback secret database'},409),/Traceback|secret|database/);
});
const source={id:1,discount_total:'0',items:[{id:5}]};
const orders=[source,{id:2,discount_total:'100'}];
const transferContext={source,orders,src:'1',dst:'2',qty:{5:'1'},setMsg(){},setQty(){},load:async()=>{}};
test('canceling discounted transfer prevents API write',async()=>{
 let called=false;let prompt;
 await action('src/app/order-transfer/page.tsx','move',{...transferContext,confirm:message=>{prompt=message;return false},api:async()=>{called=true}});
 assert.equal(called,false);assert.match(prompt,/تخفیف/);
});
test('confirmed discounted transfer sends explicit reset agreement',async()=>{
 let body;
 await action('src/app/order-transfer/page.tsx','move',{...transferContext,confirm:()=>true,api:async(path,init)=>{body=JSON.parse(init.body)}});
 assert.equal(body.confirm_discount_reset,true);
});
test('failed transfer preserves quantities and shows error',async()=>{
 let reset=false;let message;
 await action('src/app/order-transfer/page.tsx','move',{...transferContext,confirm:()=>true,api:async()=>{throw Error('سفارش تغییر کرده است')},setQty:()=>{reset=true},setMsg:v=>{message=v}});
 assert.equal(reset,false);assert.match(message,/تغییر کرده/);
});
test('successful POS recalculation clears prior error',async()=>{
 const messages=['old error'];let preview;
 await action('src/app/pos/page.tsx','calculatePreview',{itemsPayload:()=>[{product:1,quantity:1}],branches:[{id:1}],selectedBranchId:'1',overrideToken:async()=>'',manualAmount:'',manualPercent:'',discountCode:'',orderType:'TAKEAWAY',mixed:false,api:async()=>({grand_total:1000}),setPreview:v=>{preview=v},setMessage:v=>messages.push(v)});
 assert.equal(messages.at(-1),'');assert.equal(preview.grand_total,1000);
});
test('failed POS recalculation discards the old price preview',async()=>{
 let preview={grand_total:900};
 await assert.rejects(action('src/app/pos/page.tsx','calculatePreview',{itemsPayload:()=>[{product:1,quantity:1}],branches:[{id:1}],selectedBranchId:'1',overrideToken:async()=>{throw Error('تأیید مدیر لازم است')},setPreview:v=>{preview=v},setMessage(){}}));
 assert.equal(preview,null);
});
test('reversed sales range is rejected without querying API',async()=>{
 let called=false,message;
 await action('src/app/sales-analytics/page.tsx','load',{start:'2026-11-29',end:'2026-11-01',emptyReport:{},setLoading(){},setData(){},setMessage:v=>{message=v},api:async()=>{called=true;return {}}},'"1"');
 assert.equal(called,false);assert.match(message,/تاریخ/);
});
test('same-day sales range is queried normally',async()=>{
 let path;
 await action('src/app/sales-analytics/page.tsx','load',{start:'2026-11-29',end:'2026-11-29',setLoading(){},setData(){},setMessage(){},api:async value=>{path=value;return {}}},'"1"');
 assert.match(path,/start=2026-11-29&end=2026-11-29/);
});
test('shift close dialog fetches the current balance before showing it',async()=>{
 let shown,dialog,path;
 await action('src/app/cashier/page.tsx','prepareCloseShift',{api:async value=>{path=value;return {id:1,is_open:true,expected_cash:'1500'}},setPreparingCloseShift(){},setMsg(){},setClosingShift:v=>{shown=v},setActualCash(){},setDialog:v=>{dialog=v}},'1');
 assert.equal(path,'/cash-shifts/1/');assert.equal(shown.expected_cash,'1500');assert.equal(dialog,'close');
});
test('shift close dialog stays closed when balance refresh fails',async()=>{
 let opened=false,message;
 await action('src/app/cashier/page.tsx','prepareCloseShift',{api:async()=>{throw Error('دریافت مانده انجام نشد')},setPreparingCloseShift(){},setMsg:v=>{message=v},setClosingShift(){},setActualCash(){},setDialog:()=>{opened=true}},'1');
 assert.equal(opened,false);assert.match(message,/مانده/);
});
