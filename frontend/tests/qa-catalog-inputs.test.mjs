import test from "node:test";
import assert from "node:assert/strict";
import {action} from "./helpers/page-actions.mjs";

async function posData(){
 let products,accounts;
 await action("src/app/pos/page.tsx","load",{
  setInitialLoading(){},setInitialError(){},setProducts:value=>{products=value},setBankAccounts:value=>{accounts=value},
  setCategories(){},setBranches(){},setSelectedBranchId(){},setTables(){},setZones(){},setDeliveryZone(){},setPagers(){},setCustomers(){},
  localStorage:{getItem:()=>null},deliveryZone:"",
  api:async path=>{
   if(path.startsWith("/products/"))return[{id:1,is_available:true},{id:2,is_available:false}];
   if(path==="/branches/")return[{id:1,is_active:true}];
   if(path==="/bank-accounts/")return[{id:1,is_active:true},{id:2,is_active:false}];
   return[];
  }
 });
 await new Promise(resolve=>setTimeout(resolve,0));
 return{products,accounts};
}
test("POS excludes unavailable products from its loaded sale catalog",async()=>{
 const {products}=await posData();
 assert.deepEqual(products.map(p=>p.id),[1]);
});
test("POS loads active payment destinations instead of an always-empty list",async()=>{
 const {accounts}=await posData();
 assert.deepEqual(accounts.map(p=>p.id),[1]);
});

function productContext(overrides={}){
 return{mayManageCatalog:true,selectedBranchId:1,productForm:{name:"QA",price:"۱٬۲۳۴",category:"",product_type:"PREPARED_ITEM",stock_item:"",preparation_station:""},editingProduct:null,setSavingProduct(){},setMessage(){},closeProductDialog(){},load:async()=>{},...overrides};
}
test("Persian product price reaches the API as an integer",async()=>{
 let body;
 await action("src/app/products/page.tsx","saveProduct",productContext({api:async(path,options)=>{body=JSON.parse(options.body);return{id:1}}}),"{preventDefault(){}}");
 assert.equal(body.price,1234);
});
test("negative product price is rejected before a write",async()=>{
 let called=false;
 await action("src/app/products/page.tsx","saveProduct",productContext({productForm:{name:"QA",price:"-1"},api:async()=>{called=true;return{id:1}}}),"{preventDefault(){}}");
 assert.equal(called,false);
});

function zoneContext(overrides={}){
 return{branches:[{id:1}],zone:{name:"QA",code:"QA",delivery_fee:"۵۰۰٬۰۰۰",min_order_amount:"١٠٠٠",free_delivery_above:"۰",estimated_minutes:"۳۵"},setBusy(){},setMessage(){},close(){},load:async()=>{},...overrides};
}
test("localized delivery amounts and minutes are submitted as numbers",async()=>{
 let body;
 await action("src/app/delivery/page.tsx","addZone",zoneContext({api:async(path,options)=>{body=JSON.parse(options.body);return{id:1}}}));
 assert.equal(body.delivery_fee,500000);assert.equal(body.min_order_amount,1000);assert.equal(body.free_delivery_above,0);assert.equal(body.estimated_minutes,35);
});
test("invalid delivery amounts are rejected before a write",async()=>{
 let called=false;
 await action("src/app/delivery/page.tsx","addZone",zoneContext({zone:{name:"QA",code:"QA",delivery_fee:"-1",min_order_amount:"0",free_delivery_above:"0",estimated_minutes:"35"},api:async()=>{called=true;return{id:1}}}));
 assert.equal(called,false);
});
test("renaming a category refreshes cached product category labels",async()=>{
 let products=[{id:1,category:5,category_name:"Old"},{id:2,category:6,category_name:"Other"}];
 await action("src/app/products/page.tsx","saveCategory",{
  selectedBranchId:1,categoryName:"New",savingCategory:false,editingCategory:{id:5},branchCategories:[],
  setSavingCategory(){},setMessage(){},setCategories(){},setProductForm(){},closeCategoryDialog(){},
  setProducts:update=>{products=update(products)},api:async()=>({id:5,name:"New",branch:1})
 },"{preventDefault(){}}");
 assert.equal(products[0].category_name,"New");assert.equal(products[1].category_name,"Other");
});
