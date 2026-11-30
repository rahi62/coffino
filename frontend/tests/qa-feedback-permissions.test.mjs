import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {action,renderPage} from './helpers/page-actions.mjs';
const waste='src/app/waste/page.tsx';
test('failed waste mutation clears old success and preserves the entered form',async()=>{
 const messages=['✓ previous success'];let reset=false;
 await action(waste,'save',{f:{item:'1',quantity:'99',reason:'QA',note:'retain'},setMsg:v=>messages.push(v),setF:()=>{reset=true},api:async()=>{throw Error('موجودی کافی نیست')},load:async()=>{}});
 assert.equal(messages[1],'');assert.equal(messages.at(-1),'موجودی کافی نیست');assert.equal(reset,false);
});
test('saved waste with failed refresh reports saved state and refresh failure',async()=>{
 const messages=[];let reset;
 await action(waste,'save',{f:{item:'1',quantity:'1',reason:'QA',note:'QA'},setMsg:v=>messages.push(v),setF:v=>{reset=v},api:async()=>({}),load:async()=>{throw Error('network unavailable')}});
 assert.equal(reset.quantity,'');assert.match(messages.at(-1),/ثبت شد/);assert.match(messages.at(-1),/به‌روزرسانی/);
});
const kitchenDeps={'@/lib/api':{},'lucide-react':{ChefHat:()=>null,RefreshCw:()=>null}};
test('kitchen access failure does not render an empty queue explanation',()=>{
 const html=renderPage('src/app/kitchen/page.tsx',[[],'','دسترسی ندارید',false,null],kitchenDeps);
 assert.match(html,/دسترسی ندارید/);assert.doesNotMatch(html,/سفارش در حال آماده‌سازی وجود ندارد/);
});
test('successful empty kitchen response still explains the empty queue',()=>{
 assert.match(renderPage('src/app/kitchen/page.tsx',[[],'','',false,null],kitchenDeps),/سفارش در حال آماده‌سازی وجود ندارد/);
});
test('failed kitchen refresh removes stale actionable tickets',async()=>{
 let rows=[{id:1}];let error;
 await action('src/app/kitchen/page.tsx','loadTickets',{api:async()=>{throw 'دسترسی ندارید'},setTickets:v=>{rows=v},setError:v=>{error=v},setIsLoading(){}},'false');
 assert.equal(rows.length,0);assert.ok(error);
});
const cashierDeps={'@/lib/api':{},'@/lib/calendar':{formatLocalizedDate:()=>''},'@/components/form-dialog':{default:()=>null}};
const cashierState=allowed=>[[{id:1,name:'QA',is_active:true}],[],[],[],1,'','','','',false,false,false,null,null,'0',{'settings.manage':allowed}];
test('register creation is hidden for cashier and available to settings manager',()=>{
 const html=renderPage('src/app/cashier/page.tsx',cashierState(false),cashierDeps);
 assert.doesNotMatch(html,/>ایجاد صندوق<|ابتدا یک صندوق ایجاد کنید/);assert.match(html,/مدیر/);
 assert.match(renderPage('src/app/cashier/page.tsx',cashierState(true),cashierDeps),/>ایجاد صندوق</);
});
test('register action rejects unauthorized callers before writing',async()=>{
 let called=false;const messages=[];
 await action('src/app/cashier/page.tsx','createRegister',{permissions:{'settings.manage':false},selectedBranch:{id:1},registerName:'QA',setMsg:v=>messages.push(v),setCreatingRegister(){},api:async()=>{called=true;throw Error('دسترسی ندارید')}});
 assert.equal(called,false);assert.match(messages.at(-1),/دسترسی/);
});
test('recovery identifier has a persistent Persian label and Persian placeholder',()=>{
 const html=renderPage('src/app/forgot-password/page.tsx',[],{'next/link':{default:({children,...props})=>React.createElement('a',props,children)},'lucide-react':{ArrowRight:()=>null,Coffee:()=>null,ShieldCheck:()=>null},'@/components/otp-form':{default:()=>null},'@/lib/auth':{}});
 assert.match(html,/<label[^>]*for="recovery-identifier"[^>]*>نام کاربری، ایمیل یا شماره همراه<\/label>/);
 assert.match(html,/<input[^>]*id="recovery-identifier"/);assert.doesNotMatch(html,/username \/ email/);
});
test('cashier loads effective backend permissions before enabling register creation',async()=>{
 let permissions={};const paths=[];
 await action('src/app/cashier/page.tsx','load',{api:async path=>{paths.push(path);return path==='/permissions/me/'?{permissions:{'settings.manage':true}}:[]},setLoading(){},setPermissions:v=>{permissions=v},setBranches(){},setRegisters(){},setShifts(){},setMovements(){},setSelectedBranchId(){},setMsg(){}});
 assert.ok(paths.includes('/permissions/me/'));assert.equal(permissions['settings.manage'],true);
});
test('failed cashier refresh revokes previously displayed management controls',async()=>{
 let permissions={'settings.manage':true};let message;
 await action('src/app/cashier/page.tsx','load',{api:async()=>{throw Error('دسترسی ندارید')},setLoading(){},setPermissions:v=>{permissions=v},setMsg:v=>{message=v}});
 assert.equal(Boolean(permissions['settings.manage']),false);assert.match(message,/دسترسی/);
});
