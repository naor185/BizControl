"use client";
import { useEffect,useState,useCallback } from "react";
import Link from "next/link";
import { Bell, CalendarDays, CalendarPlus, Camera, ClipboardCheck, CreditCard, Star, ChevronLeft } from "lucide-react";
import { apiFetch, getToken } from "@/lib/api";
import { type Customer } from "@/lib/auth";
import { type Booking,isUpcoming } from "@/components/BookingCard";
import { getPayments, type CustomerPayment } from "@/lib/customerPayments";
import CustomerPaymentCard from "@/components/CustomerPaymentCard";

const ui={card:{border:"1px solid #dae9ef",background:"#fff",padding:16,borderRadius:20,boxShadow:"0 3px 8px #123b5010"},link:{display:"flex",justifyContent:"center",alignItems:"center",gap:6,minHeight:44,padding:"8px 11px",borderRadius:12,fontSize:13,fontWeight:800,textDecoration:"none",flex:1}} as const;
export default function CustomerDashboard({customer}:{customer:Customer}){
 const [bookings,setBookings]=useState<Booking[]|null>(null);
 const [payments,setPayments]=useState<CustomerPayment[]|null>(null);
 const [paymentError,setPaymentError]=useState(false);
 const load=useCallback(()=>{
     if(!getToken())return;
     apiFetch<Booking[]>("/api/marketplace/auth/my-bookings").then(setBookings).catch(()=>setBookings(null));
     setPaymentError(false);getPayments().then(setPayments).catch(()=>setPaymentError(true));
 },[customer.id]);
 useEffect(()=>{load();const visible=()=>{if(!document.hidden)load()};window.addEventListener("focus",load);document.addEventListener("visibilitychange",visible);return()=>{window.removeEventListener("focus",load);document.removeEventListener("visibilitychange",visible)}},[load]);
 const next=(bookings||[]).filter(isUpcoming).sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at)))[0];
 const pending=(payments||[]).filter(p=>p.status==="waiting"||p.status==="reported");
 const count=pending.filter(p=>p.status==="waiting").length;
 const tiles=[{label:"התורים שלי",detail:"תורים קרובים והיסטוריה",href:"/me/bookings",Icon:CalendarDays},
 {label:"קביעת תור",detail:"לעסק קיים או חדש",href:"/explore",Icon:CalendarPlus},
 {label:"תשלומים וקבלות",detail:"בקשות והיסטוריה",href:"/me/payments",Icon:CreditCard},
 {label:"מועדוני לקוחות",detail:"נקודות והטבות לפי עסק",href:"#my-businesses",Icon:Star},
 {label:"תמונות טיפול",detail:"הגלריה האישית",href:"/me/photos",Icon:Camera},
 {label:"הצהרות בריאות",detail:"מילוי ומעקב",href:"/me/health",Icon:ClipboardCheck}];
 return <div dir="rtl" className="customer-dashboard" style={{maxWidth:1080,margin:"0 auto",padding:"18px 16px 0",color:"#163244"}}>
 <style>{`.customer-dashboard-grid{display:grid;gap:14px;grid-template-columns:1fr}.customer-dashboard-tiles{display:grid;gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}@media(min-width:800px){.customer-dashboard-grid{grid-template-columns:1fr 1fr;align-items:stretch}.customer-dashboard-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}.customer-dashboard-hero{display:flex;flex-direction:column;justify-content:center}}`}</style>
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
 <strong dir="ltr" style={{fontSize:21,fontWeight:900}}>Biz<span style={{color:"#087ca7"}}>Find</span></strong>
 <Link href="/me/payments" aria-label={`בקשות תשלום ממתינות: ${count}`} style={{width:44,height:44,position:"relative",border:"1px solid #deedf3",borderRadius:14,display:"grid",placeItems:"center",color:"#163244",background:"#fff"}}>
 <Bell size={23}/>{count>0&&<span style={{position:"absolute",top:-4,left:-3,background:"#b84937",color:"#fff",minWidth:19,padding:"1px 4px",borderRadius:20,fontSize:11,textAlign:"center",fontWeight:700}}>{count}</span>}</Link>
 </div>
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:15}}>
 <div><div style={{color:"#256d88",fontWeight:700,fontSize:13}}>האזור האישי שלי</div><h1 style={{fontSize:28,margin:"3px 0"}}>{customer.first_name?`היי ${customer.first_name}`:"שלום!"}</h1><p style={{fontSize:13,color:"#5c7481",margin:0}}>כל מה שחשוב לך, במקום אחד.</p></div>
 <div style={{width:48,height:48,borderRadius:"50%",background:"#d8eff9",color:"#176d92",display:"grid",placeItems:"center",fontWeight:800,fontSize:20}}>{customer.first_name?.[0]||"?"}</div>
 </div>
 <div className="customer-dashboard-grid">
 <section className="customer-dashboard-hero" style={{...ui.card,background:"#123b50",color:"#fff",border:"none"}}>
 <div style={{fontSize:12,color:"#a9e4f7",fontWeight:700}}>התור הקרוב שלך</div>
 {next?<><h2 style={{fontSize:21,margin:"8px 0 2px"}}>{next.service_name||"תור"} · {next.studio_name}</h2><p style={{fontSize:13,color:"#d2edf7",margin:"2px 0 10px"}}>{next.artist_name}</p><p style={{fontSize:14,margin:"0 0 15px"}}>{next.starts_at?new Date(next.starts_at).toLocaleString("he-IL",{weekday:"long",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"}):""}</p></>:<p style={{fontSize:14}}>{bookings===null?"טוען את התורים...":"אין תור קרוב כרגע."}</p>}
 <div style={{display:"flex",gap:8}}><Link href="/me/bookings" style={{...ui.link,background:"#fff",color:"#123b50"}}>פרטי התורים <ChevronLeft size={15}/></Link><Link href={next?`/b/${encodeURIComponent(next.studio_slug)}/book`:"/explore"} style={{...ui.link,color:"#fff",border:"1px solid #ffffff55"}}>קביעת תור חדש</Link></div>
 </section>
 <section style={ui.card}>
 <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,gap:6}}><h2 style={{fontSize:18,margin:0}}>מחכה לטיפול</h2><Link href="/me/payments" style={{fontSize:12,color:"#087ca7",fontWeight:800}}>{count?count+" בקשות תשלום":"תשלומים"}</Link></div>
 {paymentError?<p role="alert">לא ניתן לטעון בקשות. <button type="button" onClick={load}>נסו שוב</button></p>:payments===null?<p style={{color:"#5c7481"}}>טוען...</p>:!pending.length?<p style={{color:"#5c7481",margin:"12px 0"}}>אין בקשות תשלום פתוחות כרגע.</p>:<div style={{display:"grid",gap:8}}>{pending.slice(0,3).map(p=><CustomerPaymentCard key={p.kind+p.id} payment={p}/>)}</div>}
 {pending.length>3&&<Link href="/me/payments" style={{display:"inline-block",marginTop:10,fontSize:13}}>כל הבקשות ←</Link>}
 </section></div>
 <h2 style={{fontSize:18,margin:"19px 0 10px"}}>גישה מהירה</h2><div className="customer-dashboard-tiles">
 {tiles.map(({label,detail,href,Icon})=><Link key={label} href={href} style={{display:"flex",alignItems:"center",gap:8,border:"1px solid #dae9ef",borderRadius:15,background:"#fff",color:"#163244",padding:"12px 9px",minHeight:70,textDecoration:"none",minWidth:0}}><div style={{display:"grid",placeItems:"center",width:36,height:36,flexShrink:0,borderRadius:12,color:"#087ca7",background:"#e9f5fa"}}><Icon size={20}/></div><div style={{minWidth:0}}><b style={{fontSize:13,display:"block"}}>{label}</b><small style={{fontSize:11,color:"#5c7481"}}>{detail}</small></div></Link>)}
 </div>
 </div>
}
