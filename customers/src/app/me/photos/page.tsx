"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { ArrowRight, Camera } from "lucide-react";
import { apiFetch,imgUrl } from "@/lib/api";
type Photo={id:string;photo_url:string;caption:string|null;studio_name:string;created_at:string|null};
export default function MyPhotos(){
 const [photos,setPhotos]=useState<Photo[]|null>(null);const [error,setError]=useState("");
 useEffect(()=>{apiFetch<Photo[]>("/api/marketplace/auth/my-account-photos").then(setPhotos).catch(()=>setError("לא הצלחנו לטעון את התמונות. התחברו שוב."))},[]);
 return <main dir="rtl" style={{maxWidth:850,margin:"auto",padding:"20px 16px 90px",color:"#163244"}}>
 <Link href="/me" style={{display:"inline-flex",alignItems:"center",gap:7,textDecoration:"none"}}><ArrowRight size={18}/> האזור האישי</Link>
 <h1 style={{fontSize:26,display:"flex",alignItems:"center",gap:8}}><Camera size={23}/> תמונות טיפול</h1>
 {error&&<p role="alert">{error}</p>}{!error&&photos===null&&<p>טוען...</p>}{photos?.length===0&&<p>אין תמונות להצגה כרגע.</p>}
 {photos&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(140px,1fr))",gap:12}}>{photos.map(p=><a key={p.id} href={imgUrl(p.photo_url)} target="_blank" rel="noopener noreferrer" style={{color:"inherit",textDecoration:"none",background:"#fff",border:"1px solid #dae9ef",borderRadius:15,overflow:"hidden",display:"block"}}><img src={imgUrl(p.photo_url)} alt={p.caption||"תמונת טיפול"} style={{width:"100%",aspectRatio:"1",objectFit:"cover"}}/><div style={{padding:10,fontSize:13}}><b>{p.studio_name}</b><div>{p.caption}</div><small>{p.created_at?new Date(p.created_at).toLocaleDateString("he-IL"):""}</small></div></a>)}</div>}
 </main>
}
