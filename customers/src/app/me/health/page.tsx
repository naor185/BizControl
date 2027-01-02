"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { HealthStatus } from "@/lib/customerPayments";
const label:Record<string,string>={waiting_client:"ממתין למילוי",waiting_performer:"נחתם על ידך · ממתין לעסק",signed:"נחתם"};
export default function HealthPage(){
 const [items,setItems]=useState<HealthStatus[]|null>(null);const [error,setError]=useState("");const [busy,setBusy]=useState("");
 function load(){apiFetch<HealthStatus[]>("/api/marketplace/auth/my-health-status").then(setItems).catch(()=>setError("לא ניתן לטעון את ההצהרות. התחברו שוב."))}
 useEffect(()=>{load();window.addEventListener("focus",load);return()=>window.removeEventListener("focus",load)},[]);
 return <main dir="rtl" style={{maxWidth:760,margin:"auto",padding:"20px 16px 90px",color:"#163244"}}>
 <Link href="/me" style={{display:"inline-flex",alignItems:"center",gap:7,textDecoration:"none"}}><ArrowRight size={18}/> האזור האישי</Link>
 <h1 style={{fontSize:26}}>הצהרות בריאות</h1><p style={{color:"#5c7481",fontSize:13}}>מצב ההצהרות שנפתחו עבורך בעסקים שאליהם את/ה מקושר/ת. אין כאן שיתוף תשובות רפואיות.</p>
 {error&&<p role="alert">{error}</p>}{!error&&items===null&&<p>טוען...</p>}{items?.length===0&&<p>אין הצהרות להצגה.</p>}
 <div style={{display:"grid",gap:12}}>{items?.map(d=><article key={d.id} style={{border:"1px solid #dae9ef",borderRadius:16,background:"#fff",padding:16}}>
 <b>{d.title}</b><div style={{fontSize:13,color:"#5c7481"}}>{d.studio_name} · {label[d.status]||d.status}</div>
 {d.can_fill&&<button disabled={!!busy} style={{marginTop:12,background:"#087ca7",color:"white",border:0,borderRadius:10,padding:"10px 16px",minHeight:44,fontWeight:700}} onClick={async()=>{setBusy(d.id);setError("");try{const r=await apiFetch<{url:string}>(`/api/marketplace/auth/my-health-status/${d.id}/open`);window.location.assign(r.url)}catch(e){setBusy("");setError((e as Error).message)}}}>{busy===d.id?"פותח...":"למילוי הצהרה"}</button>}
 {d.status==="waiting_client"&&!d.can_fill&&<p style={{fontSize:13}}>פנו לעסק לקבלת קישור מעודכן.</p>}</article>)}</div>
 </main>
}
