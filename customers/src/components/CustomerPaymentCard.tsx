"use client";
import { useState } from "react";
import { type CustomerPayment, formatMoney, openPayment } from "@/lib/customerPayments";

const STATUS:Record<CustomerPayment["status"],string>={waiting:"ממתין לתשלום",reported:"דווח ששולם · ממתין לאישור",paid:"שולם",canceled:"בוטל"};
export default function CustomerPaymentCard({payment}:{payment:CustomerPayment}){
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState("");
    return <article style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:10,alignItems:"center",padding:13,border:"1px solid #b5d6e8",background:"#f5fbff",borderRadius:15}}>
        <div style={{minWidth:0}}>
            <div style={{fontSize:12,color:"#286e91",fontWeight:700}}>{payment.label}</div>
            <strong style={{fontSize:15,display:"block",overflowWrap:"anywhere"}}>{payment.studio_name}</strong>
            <small style={{color:"#5c7481",fontSize:12}}>{payment.appointment_at ? new Date(payment.appointment_at).toLocaleDateString("he-IL") : STATUS[payment.status]}</small>
            {payment.appointment_at && <small style={{display:"block",color:"#5c7481"}}>{STATUS[payment.status]}</small>}
        </div>
        <div style={{display:"grid",justifyItems:"end",gap:6}}>
            <strong dir="ltr" style={{fontSize:20,fontVariantNumeric:"tabular-nums"}}>{formatMoney(payment.amount_cents)}</strong>
            {payment.status==="waiting" && <button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{await openPayment(payment)}catch(e){setError((e as Error).message);setBusy(false)}}} style={{border:0,background:"#087ca7",color:"#fff",fontWeight:700,borderRadius:10,minHeight:44,padding:"7px 15px"}}>{busy?"פותח...":"לתשלום"}</button>}
        </div>
        {error && <p role="alert" style={{margin:0,gridColumn:"1 / -1",color:"#b91c1c",fontSize:12}}>{error}</p>}
    </article>;
}
