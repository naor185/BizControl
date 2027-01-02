"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { ArrowRight, ReceiptText } from "lucide-react";
import { apiFetch, API, getToken } from "@/lib/api";
import { getPayments, type CustomerPayment } from "@/lib/customerPayments";
import CustomerPaymentCard from "@/components/CustomerPaymentCard";
type Receipt={id:string;doc_type_label:string;doc_number:number;total_ils:number;issued_at:string;business_name:string};
export default function PaymentsPage(){
    const [items,setItems]=useState<CustomerPayment[]|null>(null);
    const [receipts,setReceipts]=useState<Receipt[]|null>(null);
    const [error,setError]=useState("");
    const [receiptError,setReceiptError]=useState(false);
    const load=useCallback(()=>{
        if(!getToken()){setError("התחברו לחשבון כדי לצפות בתשלומים.");return;}
        setError("");
        getPayments().then(setItems).catch(()=>setError("לא ניתן לטעון את בקשות התשלום"));
        apiFetch<Receipt[]>("/api/marketplace/auth/my-account-invoices").then(setReceipts).catch(()=>setReceiptError(true));
    },[]);
    useEffect(()=>{load();window.addEventListener("focus",load);const visible=()=>{if(!document.hidden)load()};document.addEventListener("visibilitychange",visible);return()=>{window.removeEventListener("focus",load);document.removeEventListener("visibilitychange",visible)}},[load]);
    const open=(items||[]).filter(x=>x.status==="waiting"||x.status==="reported");
    const history=(items||[]).filter(x=>x.status==="paid"||x.status==="canceled");
    return <main dir="rtl" style={{maxWidth:760,margin:"auto",padding:"20px 16px 90px",color:"#163244"}}>
        <Link href="/me" style={{display:"inline-flex",alignItems:"center",gap:7,textDecoration:"none",fontSize:14}}><ArrowRight size={18}/> האזור האישי</Link>
        <h1 style={{fontSize:26,margin:"16px 0 4px"}}>תשלומים וקבלות</h1>
        <p style={{color:"#5c7481",fontSize:13,margin:"0 0 18px"}}>בקשות תשלום ומקדמות שנשלחו אל החשבון שלך.</p>
        {error && <p role="alert">{error} <button onClick={load}>נסו שוב</button></p>}
        {!error && items===null && <p>טוען...</p>}
        {!error && items!==null && <>
            <h2 style={{fontSize:18}}>מחכה לטיפול ({open.length})</h2>
            {open.length===0?<p style={{color:"#5c7481"}}>אין בקשות פתוחות כרגע.</p>:<div style={{display:"grid",gap:10}}>{open.map(p=><CustomerPaymentCard key={p.kind+p.id} payment={p}/>)}</div>}
            {!!history.length && <><h2 style={{fontSize:18,marginTop:24}}>היסטוריית בקשות</h2><div style={{display:"grid",gap:10}}>{history.map(p=><CustomerPaymentCard key={p.kind+p.id} payment={p}/>)}</div></>}
        </>}
        <h2 style={{fontSize:18,marginTop:24}}>הקבלות שלי</h2>
        {receiptError ? <p>לא ניתן לטעון קבלות כרגע.</p> : receipts===null ? <p>טוען...</p> : !receipts.length ? <p>אין קבלות עדיין.</p> : <div style={{display:"grid",gap:9}}>
            {receipts.map(r=><button key={r.id} type="button" onClick={()=>window.open(`${API}/receipt/${encodeURIComponent(r.id)}`,"_blank","noopener")} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,border:"1px solid #dae9ef",background:"#fff",borderRadius:14,padding:14,textAlign:"right",color:"inherit"}}>
                <div><div style={{display:"flex",alignItems:"center",gap:7,fontWeight:700}}><ReceiptText size={17}/>{r.doc_type_label} #{r.doc_number}</div><small>{r.business_name} · {r.issued_at?new Date(r.issued_at).toLocaleDateString("he-IL"):""}</small></div>
                <strong dir="ltr">₪{r.total_ils.toLocaleString("he-IL")}</strong>
            </button>)}
        </div>}
    </main>
}
