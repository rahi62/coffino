"use client";
import {useEffect,useState} from "react";import {api} from "@/lib/api";const m=(v:any)=>Number(v||0).toLocaleString("fa-IR");
export default function Waste(){const [perms,setPerms]=useState<any>({}),[items,setItems]=useState<any[]>([]),[rows,setRows]=useState<any[]>([]),[r,setR]=useState<any>({}),[msg,setMsg]=useState(""),[f,setF]=useState({item:"",quantity:"",reason:"خرابی/کیفیت",note:""});
 const load=()=>Promise.all([api<any[]>("/inventory-items/"),api<any[]>("/waste-records/"),api<any>("/reports/food-cost/"),api<any>("/permissions/me/")]).then(([i,w,rep,p])=>{setItems(i);setRows(w);setR(rep);setPerms(p.permissions||{})});useEffect(()=>{load().catch(e=>setMsg(e.message))},[]);
 const save=async()=>{
  setMsg("");
  try{
   await api("/waste/create/",{method:"POST",body:JSON.stringify({...f,item:Number(f.item),quantity:Number(f.quantity)})});
   setF({...f,quantity:"",note:""});
   setMsg("✓ ضایعات ثبت و موجودی کم شد");
   try{await load()}catch{setMsg("ضایعات ثبت شد؛ به‌روزرسانی فهرست انجام نشد. برای مشاهده آخرین موجودی صفحه را تازه کنید.")}
  }catch(error:any){setMsg(error?.message||"ثبت ضایعات انجام نشد.")}
 };

 return <div><h1 className="text-3xl font-black mb-2">ضایعات و بهای مواد مصرفی</h1><p className="text-[#8d8178] mb-5">مصرف فروش و ضایعات با بهای ثبت‌شده در زمان رویداد محاسبه می‌شوند.</p>{msg&&<div className="card p-3 mb-4">{msg}</div>}
 <div className="grid md:grid-cols-4 gap-3 mb-5"><div className="card p-4"><div className="text-sm text-[#8d8178]">فروش خالص</div><b className="text-xl">{m(r.revenue)}</b></div><div className="card p-4"><div className="text-sm text-[#8d8178]">مصرف تئوریک</div><b className="text-xl">{m(r.theoretical_consumption_cost)}</b></div><div className="card p-4"><div className="text-sm text-[#8d8178]">هزینه ضایعات</div><b className="text-xl">{m(r.waste_cost)}</b></div><div className="card p-4"><div className="text-sm text-[#8d8178]">بهای مواد مصرفی</div><b className="text-xl">{r.food_cost_percent==null?"—":Number(r.food_cost_percent).toFixed(1)+"%"}</b></div></div>
 <div className="grid md:grid-cols-2 gap-5">{perms["waste.manage"]&&<div className="card p-4"><h2 className="font-black text-lg mb-3">ثبت ضایعات</h2><select className="btn w-full mb-2" value={f.item} onChange={e=>setF({...f,item:e.target.value})}><option value="">ماده اولیه...</option>{items.map(x=><option key={x.id} value={x.id}>{x.name} — موجودی {x.current_stock}</option>)}</select><input className="border rounded-xl p-2 w-full mb-2" placeholder="مقدار" value={f.quantity} onChange={e=>setF({...f,quantity:e.target.value})}/><input className="border rounded-xl p-2 w-full mb-2" placeholder="علت" value={f.reason} onChange={e=>setF({...f,reason:e.target.value})}/><input className="border rounded-xl p-2 w-full" placeholder="توضیح" value={f.note} onChange={e=>setF({...f,note:e.target.value})}/><button className="btn btn-primary mt-3" onClick={save}>ثبت و کسر از انبار</button></div>}
 <div className="card p-4"><h2 className="font-black text-lg mb-3">آخرین ضایعات</h2>{rows.slice(0,20).map(x=><div className="border-t py-2 flex justify-between" key={x.id}><div><b>{x.item_name}</b><div className="text-xs">{x.reason} — {x.quantity}</div></div><b>{m(x.total_cost)} ریال</b></div>)}</div></div></div>}
