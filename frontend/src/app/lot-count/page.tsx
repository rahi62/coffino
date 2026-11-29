"use client";
import {useEffect,useState} from "react";
import {api} from "@/lib/api";
import {asciiDigits} from "@/lib/registration-state.mjs";
import {formatLocalizedDate} from "@/lib/calendar";
import {label} from "@/lib/i18n";
export default function LotCount(){
 const [lots,setLots]=useState<any[]>([]),[counts,setCounts]=useState<any[]>([]),[values,setValues]=useState<Record<number,string>>({}),[msg,setMsg]=useState(""),[title,setTitle]=useState("شمارش Lot");
 const [branches,setBranches]=useState<any[]>([]),[branch,setBranch]=useState(""),[busy,setBusy]=useState(false);
 const load=async()=>{const [r,c,b]=await Promise.all([api<any[]>("/inventory-lots/"),api<any[]>("/lot-inventory-counts/"),api<any[]>("/branches/")]);const active=b.filter(x=>x.is_active!==false);setLots(r);setCounts(c);setBranches(active);setBranch(current=>active.some(x=>String(x.id)===current)?current:active.length===1?String(active[0].id):"")};
 useEffect(()=>{void load().catch(e=>setMsg(e.message||"دریافت اطلاعات شمارش انجام نشد."))},[]);
 const create=async()=>{
  if(busy)return;
  if(!branch){setMsg("ابتدا شعبه شمارش را انتخاب کنید.");return}
  setMsg("");setBusy(true);
  try{
   const lines=lots.filter(x=>String(x.branch)===branch&&values[x.id]!==undefined&&values[x.id]!=="").map(x=>{const quantity=Number(asciiDigits(values[x.id]).replace(/[٬,\s]/g,"").replace("٫","."));if(!Number.isFinite(quantity)||quantity<0)throw new Error("موجودی شمارش‌شده باید صفر یا عدد مثبت باشد.");return{lot:x.id,counted_quantity:quantity}});
   if(!lines.length){setMsg("حداقل یک موجودی واقعی وارد کنید.");return}
   const c:any=await api("/lot-inventory-counts/create/",{method:"POST",body:JSON.stringify({branch:Number(branch),title,lines})});
   setValues({});setMsg(`✓ شمارش #${c.id} ساخته شد؛ برای اعمال اختلاف، ثبت نهایی را بزنید.`);await load();
  }catch(e:any){setMsg(e.message||"ساخت شمارش انجام نشد؛ ورودی‌ها حفظ شدند.")}finally{setBusy(false)}
 };
 const post=async(id:number)=>{if(busy)return;setBusy(true);setMsg("");try{await api(`/lot-inventory-counts/${id}/post_count/`,{method:"POST",body:"{}"});setMsg("✓ مغایرت‌ها در انبار ثبت شدند.");await load()}catch(e:any){setMsg(e.message||"ثبت نهایی انجام نشد.")}finally{setBusy(false)}};
 return <div><h1 className="text-3xl font-black mb-2">شمارش فیزیکی سری ساخت</h1><p className="text-[#8d8178] mb-5">اختلاف موجودی فقط هنگام ثبت نهایی اعمال می‌شود.</p>{msg&&<div role="status" className="card p-3 mb-4">{msg}</div>}
 <label className="block mb-4">شعبه شمارش<select className="btn block mt-2 w-full sm:w-auto" value={branch} disabled={busy} onChange={e=>{setBranch(e.target.value);setValues({});setMsg("")}}><option value="">انتخاب شعبه</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
 <div className="card p-4 mb-5"><div className="flex flex-col sm:flex-row gap-2 mb-3"><input aria-label="عنوان شمارش" className="border rounded-xl p-2 flex-1" value={title} onChange={e=>setTitle(e.target.value)}/><button className="btn btn-primary" disabled={busy||!branch} onClick={()=>void create()}>ساخت شمارش</button></div>
 <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-2">{lots.filter(x=>String(x.branch)===branch).map(x=><div className="border rounded-xl p-3" key={x.id}><div className="flex justify-between"><b>{x.item_name} — {x.lot_number}</b><span className="text-sm">سیستم: {x.quantity_remaining}</span></div><div className="text-xs">انقضا: {x.expires_at?formatLocalizedDate(x.expires_at):"—"}</div><input aria-label={`موجودی شمارش‌شده ${x.lot_number}`} className="border rounded-lg p-2 w-full mt-2" inputMode="decimal" disabled={busy} placeholder="موجودی شمارش‌شده" value={values[x.id]??""} onChange={e=>setValues(v=>({...v,[x.id]:e.target.value}))}/></div>)}</div>{!branch&&<p>برای نمایش اقلام، شعبه را انتخاب کنید.</p>}</div>
 <div className="space-y-3">{counts.filter(c=>String(c.branch)===branch).map(c=><div className="card p-4" key={c.id}><div className="flex justify-between items-center"><div><b>{c.title}</b><div className="text-xs text-[#8d8178]">{label(c.status)} — {formatLocalizedDate(c.created_at,true)}</div></div>{c.status==="DRAFT"&&<button className="btn btn-primary" disabled={busy} onClick={()=>void post(c.id)}>ثبت نهایی و اعمال اختلاف</button>}</div>
 <div className="text-sm mt-2">{c.lines?.length||0} سری</div></div>)}</div></div>
}
