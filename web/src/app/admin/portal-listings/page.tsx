"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { BIZFIND_URL } from "@/lib/config";
type Listing={id:string;name:string;slug:string;kind:"studio"|"import";hidden:boolean;owner_visible:boolean};
type Result={listings:Listing[];has_more:boolean};
export default function PortalListings(){
 const [allowed,setAllowed]=useState(false),[rows,setRows]=useState<Listing[]>([]),[q,setQ]=useState(""),[hidden,setHidden]=useState(false),[offset,setOffset]=useState(0),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function load(){
  setBusy(true);setError("");
  try{ const data=await apiFetch<Result>("/api/admin/portal-listings?"+new URLSearchParams({q,hidden_only:String(hidden),offset:String(offset)}));setRows(data.listings);setMore(data.has_more);setAllowed(true);}
  catch{setAllowed(false);setError("אין הרשאה או שהרשימה לא זמינה.");}finally{setBusy(false);}
 }
 useEffect(()=>{void load();},[hidden,offset]); // eslint-disable-line react-hooks/exhaustive-deps
 async function change(row:Listing){
  if(!window.confirm(row.hidden?"להחזיר את "+row.name+" לפורטל בהתאם להגדרות הבעלים?":"להסיר את "+row.name+" מהפורטל בלבד? הנתונים נשמרים."))return;
  setBusy(true);setError("");
  try{await apiFetch("/api/admin/portal-listings/"+row.kind+"/"+row.id,{method:"PATCH",body:JSON.stringify({hidden:!row.hidden})});await load();}
  catch{setError("השינוי לא בוצע");}finally{setBusy(false);}
 }
 async function openPortal(){
  setBusy(true);setError("");
  try{if(!BIZFIND_URL)throw new Error();const {code}=await apiFetch<{code:string}>("/api/admin/portal-listings/create-handoff",{method:"POST"});window.location.assign(BIZFIND_URL+"/studio/login#handoff="+encodeURIComponent(code)+"&portal_admin=1");}
  catch{setError("המעבר המאובטח לפורטל נכשל");setBusy(false);}
 }
 return <main dir="rtl" className="min-h-screen bg-slate-950 text-white p-4 sm:p-8"><div className="max-w-5xl mx-auto space-y-4"><Link href="/admin" className="text-slate-300">← חזרה לסופר אדמין</Link><h1 className="text-2xl font-bold">ניהול עסקים בפורטל BizFind</h1><p className="text-slate-300">הסרה מהפורטל לא מוחקת חשבון, תורים, תשלומים או נתונים. שחזור מכבד את בחירת הבעלים.</p>{error&&<p role="alert" className="text-red-300">{error}</p>}{allowed&&<><button disabled={busy} onClick={openPortal} className="bg-teal-600 rounded-lg px-4 py-2">פתח דף ראשי במצב ניהול</button><form onSubmit={e=>{e.preventDefault();offset===0?void load():setOffset(0);}} className="flex flex-wrap gap-2"><input aria-label="חיפוש עסק" value={q} onChange={e=>setQ(e.target.value)} className="bg-slate-800 rounded px-3 py-2" placeholder="חיפוש עסק"/><button disabled={busy} className="bg-slate-700 rounded px-3">חיפוש</button><label className="flex items-center gap-2"><input type="checkbox" checked={hidden} onChange={e=>{setOffset(0);setHidden(e.target.checked);}}/> מוסתרים בלבד</label></form><div className="space-y-2">{rows.map(row=><div key={row.kind+row.id} className="bg-slate-900 rounded-xl p-3 flex flex-wrap gap-3 items-center"><div className="flex-1 min-w-44"><p className="font-bold">{row.name}</p><p className="text-sm text-slate-400">{row.kind==="studio"?"עסק רשום":"עסק מיובא"} · {row.hidden?"מוסתר על ידי מנהל":row.owner_visible?"פתוח להצגה":"מוסתר על ידי הבעלים"}</p></div><button disabled={busy} onClick={()=>change(row)} className={row.hidden?"bg-teal-700 rounded-lg px-3 py-2":"bg-red-950 text-red-200 rounded-lg px-3 py-2"}>{row.hidden?"שחזר לפורטל":"הסר מהפורטל"}</button></div>)}{!rows.length&&!busy&&<p>אין תוצאות</p>}</div><div className="flex gap-3"><button disabled={!offset||busy} onClick={()=>setOffset(Math.max(0,offset-100))}>הקודם</button><button disabled={!more||busy} onClick={()=>setOffset(offset+100)}>הבא</button></div></>}{busy&&<p role="status">טוען...</p>}</div></main>;
}