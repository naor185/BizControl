"use client";
import { createContext, useContext, useEffect, useState, type ReactNode, type MouseEvent } from "react";
import { API } from "@/lib/api";

const KEY = "bizfind_portal_admin";
export function setPortalAdminToken(token:string) { sessionStorage.setItem(KEY,token); }
function token() { return typeof window === "undefined" ? null : sessionStorage.getItem(KEY); }
async function adminRequest(path:string, init:RequestInit={}) {
    const value=token();
    if(!value) throw new Error("התחברות ניהול נדרשת");
    const response=await fetch(API+path,{...init,cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+value}});
    if(response.status===401 || response.status===403) sessionStorage.removeItem(KEY);
    if(!response.ok) throw new Error("הפעולה לא בוצעה. בדוק את הרשאת הניהול ונסה שוב.");
    return response.json();
}
const Context=createContext(false);
export function PortalAdminProvider({children}:{children:ReactNode}){
    const [allowed,setAllowed]=useState(false);
    useEffect(()=>{
        let live=true;
        const refresh=()=>{ if(!token()){setAllowed(false);return;} adminRequest("/api/admin/portal-listings/access").then(data=>{if(live)setAllowed(data.allowed===true && data.scoped===true);}).catch(()=>{if(live)setAllowed(false);}); };
        refresh();
        window.addEventListener("focus",refresh);
        return ()=>{live=false;window.removeEventListener("focus",refresh);};
    },[]);
    return <Context.Provider value={allowed}>{allowed&&<div role="status" style={{display:"flex",justifyContent:"center",gap:12,padding:8,background:"#e0f2fe",color:"#075985",fontSize:13}}>מצב ניהול פורטל <button type="button" onClick={()=>{sessionStorage.removeItem(KEY);setAllowed(false);}} style={{textDecoration:"underline",cursor:"pointer"}}>סיום מצב ניהול</button></div>}{children}</Context.Provider>;
}
export function PortalAdminRemoveButton({id,isClaimed,name,onRemoved}:{id:string;isClaimed:boolean;name:string;onRemoved:()=>void}){
    const allowed=useContext(Context);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState("");
    async function remove(event:MouseEvent<HTMLButtonElement>){
        event.preventDefault();event.stopPropagation();
        if(busy||!allowed||!window.confirm("להסיר את "+name+" מהפורטל הציבורי? העסק וכל הנתונים שלו נשמרים, ואפשר להחזיר אותו מסופר אדמין."))return;
        setBusy(true);setError("");
        try{await adminRequest("/api/admin/portal-listings/"+(isClaimed?"studio":"import")+"/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({hidden:true})});onRemoved();}
        catch(e){setError(e instanceof Error?e.message:"ההסרה לא בוצעה");}
        finally{setBusy(false);}
    }
    if(!allowed)return null;
    return <div style={{padding:"6px 0"}}>{error&&<p role="alert" style={{color:"#b91c1c",fontSize:12}}>{error}</p>}<button type="button" onClick={remove} disabled={busy} style={{border:"1px solid #fecaca",borderRadius:8,background:"#fef2f2",color:"#991b1b",padding:"7px 10px",fontSize:12,cursor:"pointer"}}>{busy?"מסיר...":"הסר מהפורטל"}</button></div>;
}