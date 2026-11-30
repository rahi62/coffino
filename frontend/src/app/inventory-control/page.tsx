"use client";
import {useEffect,useState} from "react";
import {api} from "@/lib/api";
import {asciiDigits} from "@/lib/registration-state.mjs";
import {formatLocalizedDate} from "@/lib/calendar";
import {label} from "@/lib/i18n";
export default function InventoryControl(){
 const [items,setItems]=useState<any[]>([]),[counts,setCounts]=useState<any[]>([]),[values,setValues]=useState<Record<number,string>>({}),[title,setTitle]=useState("شمارش پایان شیفت"),[msg,setMsg]=useState("");
 const [branches,setBranches]=useState<any[]>([]),[branch,setBranch]=useState(""),[busy,setBusy]=useState(false);
 const load=async()=>{const [r,c,b]=await Promise.all([api<any[]>("/inventory-items/"),api<any[]>("/inventory-counts/"),api<any[]>("/branches/")]);const active=b.filter(x=>x.is_active!==false);setItems(r);setCounts(c);setBranches(active);setBranch(current=>active.some(x=>String(x.id)===current)?current:active.length===1?String(active[0].id):"")};
 useEffect(()=>{void load().catch(e=>setMsg(e.message||"دریافت اطلاعات شمارش انجام نشد."))},[]);
 const create=async()=>{
  if(busy)return;
  if(!branch){setMsg("ابتدا شعبه شمارش را انتخاب کنید.");return}
  setMsg("");setBusy(true);
  try{
   const lines=items.filter(x=>String(x.branch)===branch&&values[x.id]!==undefined&&values[x.id]!=="").map(x=>{const quantity=Number(asciiDigits(values[x.id]).replace(/[٬,\s]/g,"").replace("٫","."));if(!Number.isFinite(quantity)||quantity<0)throw new Error("موجودی شمارش‌شده باید صفر یا عدد مثبت باشد.");return{item:x.id,counted_quantity:quantity}});
   if(!lines.length){setMsg("حداقل یک موجودی واقعی وارد کنید.");return}
   const c:any=await api("/inventory-counts/create/",{method:"POST",body:JSON.stringify({branch:Number(branch),title,lines})});
   setValues({});setMsg(`✓ شمارش #${c.id} ساخته شد؛ برای اعمال اختلاف، ثبت نهایی را بزنید.`);await load();
  }catch(e:any){setMsg(e.message||"ساخت شمارش انجام نشد؛ ورودی‌ها حفظ شدند.")}finally{setBusy(false)}
 };
 const post=async(id:number)=>{if(busy)return;setBusy(true);setMsg("");try{await api(`/inventory-counts/${id}/post_count/`,{method:"POST",body:"{}"});setMsg("✓ مغایرت‌ها در انبار ثبت شدند.");await load()}catch(e:any){setMsg(e.message||"ثبت نهایی انجام نشد.")}finally{setBusy(false)}};
 return <div><h1 className="text-3xl font-black mb-2">شمارش فیزیکی انبار</h1><p className="text-[#8d8178] mb-5">اختلاف موجودی فقط هنگام ثبت نهایی اعمال می‌شود.</p>{msg&&<div role="status" className="card p-3 mb-4">{msg}</div>}
 <label className="block mb-4">شعبه شمارش<select className="btn block mt-2 w-full sm:w-auto" value={branch} disabled={busy} onChange={e=>{setBranch(e.target.value);setValues({});setMsg("")}}><option value="">انتخاب شعبه</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <div className="card p-4 mb-5"><div className="flex flex-col sm:flex-row gap-2 mb-3"><input aria-label="عنوان شمارش" className="border rounded-xl p-2 flex-1" value={title} onChange={e=>setTitle(e.target.value)}/><button className="btn btn-primary" disabled={busy||!branch} onClick={()=>void create()}>ساخت شمارش</button></div>
 <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2">{items.filter(x=>String(x.branch)===branch).map(x=><div className="border rounded-xl p-3" key={x.id}><div className="flex justify-between"><b>{x.name}</b><span className="text-sm">سیستم: {x.current_stock} {x.unit}</span></div><input aria-label={`موجودی شمارش‌شده ${x.name}`} className="border rounded-lg p-2 w-full mt-2" inputMode="decimal" disabled={busy} placeholder="موجودی شمارش‌شده" value={values[x.id]??""} onChange={e=>setValues(v=>({...v,[x.id]:e.target.value}))}/></div>)}</div>{!branch&&<p>برای نمایش اقلام، شعبه را انتخاب کنید.</p>}</div>
 <div className="space-y-3">{counts.filter(c=>String(c.branch)===branch).map(c=><div className="card p-4" key={c.id}><div className="flex justify-between items-center"><div><b>{c.title}</b><div className="text-xs text-[#8d8178]">{label(c.status)} — {formatLocalizedDate(c.created_at,true)}</div></div>{c.status==="DRAFT"&&<button className="btn btn-primary" disabled={busy} onClick={()=>void post(c.id)}>ثبت نهایی و اعمال اختلاف</button>}</div>
 {c.lines?.length>0&&<div className="mt-3 grid md:grid-cols-3 gap-2 text-sm">{c.lines.map((l:any)=><div className="border-t pt-2" key={l.id}>{l.item_name}: سیستم {l.system_quantity} ← واقعی {l.counted_quantity} | اختلاف <b>{l.variance}</b> | ارزش {Number(l.variance_value||0).toLocaleString("fa-IR")}</div>)}</div>}</div>)}</div></div>
}
