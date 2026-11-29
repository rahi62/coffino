"use client";
import {useEffect,useMemo,useRef,useState} from "react";import {useParams,useSearchParams} from "next/navigation";
import {label} from "@/lib/i18n";
const API=process.env.NEXT_PUBLIC_API_URL||"http://127.0.0.1:8000/api/v1";
function publicMessage(value:any,fallback="انجام این عملیات ممکن نشد. دوباره تلاش کنید."){
 const message=typeof value==='string'?value:value?.detail;
 return typeof message==='string'&&/[\u0600-\u06ff]/.test(message)&&!/[<>{}]/.test(message)?message:fallback;
}
async function readPublicResponse(response:Response,fallback:string){
 let data:any;
 try{data=await response.json()}catch{throw new Error(fallback)}
 if(!response.ok)throw new Error(publicMessage(data,fallback));
 return data;
}
function b64(v:string){const pad="=".repeat((4-v.length%4)%4),base=(v+pad).replace(/-/g,"+").replace(/_/g,"/"),raw=atob(base);return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))}
export default function PublicMenu(){
 const {slug}=useParams<{slug:string}>();const q=useSearchParams();const tableToken=q.get("table")||"";const returnedOrder=q.get("order")||"";
 const [data,setData]=useState<any>(null),[cart,setCart]=useState<Record<number,number>>({}),[name,setName]=useState(""),[phone,setPhone]=useState(""),[orderType,setOrderType]=useState("TAKEAWAY"),[msg,setMsg]=useState(""),[result,setResult]=useState<any>(null),[quote,setQuote]=useState<any>(null),[zone,setZone]=useState(""),[address,setAddress]=useState("");
 const key=useRef("");
 useEffect(()=>{fetch(`${API}/public/menu/${slug}/?${tableToken?`table=${tableToken}`:""}`).then(r=>readPublicResponse(r,"این منو فعلاً در دسترس نیست. با مجموعه تماس بگیرید یا دوباره تلاش کنید.")).then(d=>{setData(d);if(d.delivery_zones?.[0])setZone(d.delivery_zones[0].code)}).catch(e=>setMsg(publicMessage(e.message,"این منو فعلاً در دسترس نیست. با مجموعه تماس بگیرید یا دوباره تلاش کنید.")))},[slug,tableToken]);
 useEffect(()=>{if(returnedOrder)fetch(`${API}/public/orders/${returnedOrder}/`).then(r=>r.json()).then(x=>setResult({...x,access_token:returnedOrder})).catch(()=>{})},[returnedOrder]);
 useEffect(()=>{if(!result?.access_token)return;const i=setInterval(()=>fetch(`${API}/public/orders/${result.access_token}/`).then(r=>r.ok?r.json():null).then(x=>x&&setResult((old:any)=>({...old,...x}))).catch(()=>{}),5000);return()=>clearInterval(i)},[result?.access_token]);
 const products=useMemo(()=>data?.categories?.flatMap((c:any)=>c.products)||[],[data]);
 const items=()=>Object.entries(cart).filter(([,v])=>Number(v)>0).map(([id,v])=>({product:Number(id),quantity:Number(v)}));
 useEffect(()=>{if(!data||!items().length){setQuote(null);return}setQuote(null);const order_type=tableToken?"DINE_IN":orderType;const timer=setTimeout(()=>fetch(`${API}/public/menu/${slug}/preview/`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:items(),order_type,zone_code:order_type==="DELIVERY"?zone:null})}).then(r=>readPublicResponse(r,"محاسبه مبلغ سفارش انجام نشد. دوباره تلاش کنید.")).then(setQuote).catch(e=>setMsg(publicMessage(e.message,"محاسبه مبلغ سفارش انجام نشد. دوباره تلاش کنید."))),250);return()=>clearTimeout(timer)},[cart,orderType,data,slug,tableToken,zone]);
 const inc=(id:number)=>{key.current="";setCart(x=>({...x,[id]:(x[id]||0)+1}))};const dec=(id:number)=>{key.current="";setCart(x=>({...x,[id]:Math.max(0,(x[id]||0)-1)}))};
 async function subscribePush(token:string){
   if(!("serviceWorker"in navigator)||!("PushManager"in window))return;
   try{const k=await fetch(`${API}/public/menu/${slug}/push-key/`).then(r=>r.json());if(!k.enabled)return;const reg=await navigator.serviceWorker.register("/sw.js");let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(k.public_key)});await fetch(`${API}/public/orders/${token}/push-subscribe/`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({subscription:sub.toJSON()})})}catch{}
 }
 const submit=async()=>{if(!items().length){setMsg("سبد خرید خالی است");return}if(!key.current)key.current=(globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`);const type=tableToken?"DINE_IN":orderType;
   const delivery=type==="DELIVERY"?{zone_code:zone,address,recipient_name:name,phone}:null;
   setMsg("");try{
   const r=await fetch(`${API}/public/menu/${slug}/orders/`,{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key.current},body:JSON.stringify({items:items(),customer_name:name,customer_phone:phone,order_type:type,table_token:tableToken||null,delivery})});const x=await readPublicResponse(r,"سفارش ثبت نشد. اتصال اینترنت یا وضعیت پذیرش سفارش را بررسی و دوباره تلاش کنید.");
   setResult(x);setCart({});setMsg("");await subscribePush(x.access_token);if(x.payment_url)location.href=x.payment_url;
   }catch(e:any){setMsg(publicMessage(e.message,"سفارش ثبت نشد. اتصال اینترنت یا وضعیت پذیرش سفارش را بررسی و دوباره تلاش کنید."))}
 };
 if(!data)return <main className="max-w-xl mx-auto p-5">{msg?<div role="alert">{msg}</div>:"در حال بارگذاری منو..."}</main>;
 return <main className="max-w-2xl mx-auto p-4 pb-44"><header className="card p-5 mb-4 text-center"><h1 className="text-3xl font-black">{data.branch.name}</h1><p>{data.settings.welcome_text||data.branch.address}</p>{data.table&&<span className="badge">میز {data.table.number}</span>}</header>
 {msg&&<div role="alert" className="card mb-4 p-4 border border-red-200 text-red-800">{msg}</div>}
 {result&&<div className="card p-5 mb-4 text-center"><b className="text-2xl">سفارش #{result.order_number}</b><div className="mt-2">{label(result.online_status)} — {label(result.order_status)} — {label(result.payment_status)}</div>{result.delivery&&<div>ارسال: {label(result.delivery.status)}{result.delivery.courier?` — ${result.delivery.courier}`:""}</div>}</div>}
 {data.categories.map((c:any)=><section key={c.name} className="mb-6"><h2 className="text-xl font-black mb-2">{c.name}</h2><div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{c.products.map((p:any)=><div className="card p-4" key={p.id}><b>{p.name}</b><div className="text-[#b9792d] mt-2">{Number(p.price).toLocaleString("fa-IR")} ریال</div><div className="flex gap-2 items-center mt-3"><button className="btn" onClick={()=>dec(p.id)}>−</button><b>{cart[p.id]||0}</b><button className="btn btn-primary" onClick={()=>inc(p.id)}>+</button></div></div>)}</div></section>)}
 <div className="fixed bottom-0 left-0 right-0 bg-white border-t p-3"><div className="max-w-2xl mx-auto"><div className="grid grid-cols-2 gap-2 mb-2"><input className="border rounded-xl p-2" placeholder="نام" value={name} onChange={e=>setName(e.target.value)}/><input className="border rounded-xl p-2" placeholder="موبایل" value={phone} onChange={e=>setPhone(e.target.value)}/></div>{!tableToken&&<select className="border rounded-xl p-2 w-full mb-2" value={orderType} onChange={e=>setOrderType(e.target.value)}>{data.settings.allow_takeaway&&<option value="TAKEAWAY">بیرون‌بر</option>}{data.settings.allow_pickup&&<option value="PICKUP">تحویل حضوری</option>}{data.settings.allow_delivery&&<option value="DELIVERY">ارسال</option>}</select>}{orderType==="DELIVERY"&&!tableToken&&<div className="grid grid-cols-[160px_1fr] gap-2 mb-2"><select className="border rounded-xl p-2" value={zone} onChange={e=>setZone(e.target.value)}>{data.delivery_zones.map((z:any)=><option key={z.code} value={z.code}>{z.name}</option>)}</select><input className="border rounded-xl p-2" placeholder="آدرس کامل" value={address} onChange={e=>setAddress(e.target.value)}/></div>}{quote&&<div className="flex flex-wrap justify-between gap-2 text-xs mb-2"><span>منو {Number(quote.subtotal).toLocaleString("fa-IR")}</span><span>ارسال {Number(quote.delivery_fee_total||0).toLocaleString("fa-IR")}</span><span>سرویس {Number(quote.service_charge_total).toLocaleString("fa-IR")}</span><span>مالیات {Number(quote.tax_total).toLocaleString("fa-IR")}</span></div>}<button className="btn btn-primary w-full" onClick={submit}>ثبت سفارش — {Number(quote?.grand_total||0).toLocaleString("fa-IR")} ریال</button></div></div></main>
}
