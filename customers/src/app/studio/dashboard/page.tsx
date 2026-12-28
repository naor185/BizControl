"use client";

import { useEffect, useState, type FormEvent, type CSSProperties } from "react";
import Link from "next/link";
import { Building2, CalendarDays, Camera, CheckCircle2, ExternalLink, Eye, Heart, Images, ListChecks, LogOut, MapPin, Megaphone, Phone, Star, Store, X } from "lucide-react";
import { API, imgUrl } from "@/lib/api";
import { getStudioToken, clearStudioToken, goToBizControl } from "@/lib/handoff";
import { GLASS_CARD, GLASS_INPUT, PRIMARY_BTN, GLASS_BTN } from "@/lib/look";

type Profile = { name:string; slug:string; description:string; city:string; address:string; phone:string; whatsapp:string; hours:string; website:string; instagram:string; marketplace_visible:boolean; logo_url:string|null; cover_url:string|null; email_verified:boolean; trial_used:boolean; tax_business_type:string|null; rating:number|null; review_count:number };
type Gallery = { id:string; url:string; caption:string|null };
type Review = { id:string; client_name:string; rating:number; comment:string|null; is_approved:boolean; reports:number };
type Stats = { views:{ last_7_days:number; last_30_days:number }; favorites_count:number };
type ListedService = {id:string; name:string; description:string; price_cents:number; duration_minutes:number|null};
type Tab = "info"|"images"|"services"|"stats"|"upgrade";
const tabs = [{id:"info",label:"פרטי הכרטיס",icon:Store},{id:"images",label:"תמונות",icon:Images},{id:"services",label:"שירותים ומחירים",icon:ListChecks},{id:"stats",label:"חשיפה וביקורות",icon:Eye},{id:"upgrade",label:"ניהול וקידום",icon:Megaphone}] as const;
const card:CSSProperties={...GLASS_CARD,padding:"clamp(16px, 3vw, 24px)",borderRadius:16,minWidth:0};
const title:CSSProperties={fontWeight:800,fontSize:18,margin:"0 0 12px"};
const muted:CSSProperties={color:"var(--bf-muted)",fontSize:13,lineHeight:1.6};
const fields: Array<{key:"name"|"city"|"address"|"phone"|"whatsapp"|"website"|"instagram";label:string;type?:string}> = [
    {key:"name",label:"שם העסק"},{key:"city",label:"עיר"},{key:"address",label:"כתובת"},{key:"phone",label:"טלפון",type:"tel"},{key:"whatsapp",label:"וואטסאפ",type:"tel"},{key:"website",label:"אתר אינטרנט",type:"url"},{key:"instagram",label:"קישור לאינסטגרם",type:"url"},
];

async function request<T>(path:string, opts:RequestInit={}):Promise<T>{
    const token=getStudioToken();
    if(!token) throw new Error("יש להתחבר מחדש");
    const headers=new Headers(opts.headers);
    headers.set("Authorization","Bearer "+token);
    if(opts.body && !(opts.body instanceof FormData)) headers.set("Content-Type","application/json");
    const response=await fetch(API+path,{...opts,headers});
    if(response.status===401){clearStudioToken(); window.location.assign("/studio/login"); throw new Error("יש להתחבר מחדש");}
    if(!response.ok){
        const data=await response.json().catch(()=>({}));
        throw new Error(typeof data.detail==="string"?data.detail:"לא ניתן להשלים את הפעולה כרגע");
    }
    return response.status===204?undefined as T:response.json();
}

export default function StudioDashboard(){
    const [profile,setProfile]=useState<Profile|null>(null);
    const [saved,setSaved]=useState<Profile|null>(null);
    const [gallery,setGallery]=useState<Gallery[]>([]);
    const [stats,setStats]=useState<Stats|null>(null);
    const [services,setServices]=useState<ListedService[]>([]);
    const [serviceForm,setServiceForm]=useState({id:"",name:"",description:"",price:"",duration:""});
    const [reviews,setReviews]=useState<Review[]|null>(null);
    const [tab,setTab]=useState<Tab>("info");
    const [loading,setLoading]=useState(true);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState("");
    const [notice,setNotice]=useState("");
    const [confirmUpgrade,setConfirmUpgrade]=useState(false);
    const [taxType,setTaxType]=useState("");
    const [trialDays,setTrialDays]=useState<number|null>(null);
    const refresh=async()=>{
        const data=await request<Profile>("/api/marketplace/listing/profile");
        setProfile(data);setSaved(data);setTaxType(data.tax_business_type??"");
        setGallery(await request<Gallery[]>("/api/studio/upload/gallery"));
        request<ListedService[]>("/api/marketplace/listing/services").then(setServices).catch(()=>{});
        request<Stats>("/api/marketplace/my/analytics").then(setStats).catch(()=>setStats(null));
        request<Review[]>("/api/marketplace/my/reviews/pending").then(setReviews).catch(()=>setReviews(null));
    };
    useEffect(()=>{
        if(!getStudioToken()){window.location.assign("/studio/login");return;}
        (async()=>{
            try{
                const account=await request<{subscription_plan:string}>("/api/marketplace/studio/me");
                if(account.subscription_plan!=="listing_free"){await goToBizControl("/dashboard");return;}
                await refresh();
                fetch(API+"/api/marketplace/plans").then(r=>r.json()).then((plans:Array<{key:string;days:number}>)=>setTrialDays(plans.find(x=>x.key==="trial")?.days??null)).catch(()=>{});
            }catch(e){setError(e instanceof Error?e.message:"לא ניתן לטעון את החשבון");}
            finally{setLoading(false);}
        })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    },[]);
    const change=(key:keyof Profile,value:string|boolean)=>setProfile(p=>p?{...p,[key]:value}:p);
    const save=async(e:FormEvent)=>{
        e.preventDefault(); if(!profile)return;
        setBusy(true);setError("");setNotice("");
        try{
            await request("/api/marketplace/listing/profile",{method:"PATCH",body:JSON.stringify(profile)});
            await refresh();setNotice("הכרטיס נשמר בהצלחה");
        }catch(e){setError(e instanceof Error?e.message:"השמירה נכשלה");}
        finally{setBusy(false);}
    };
    const upload=async(kind:"gallery"|"logo"|"cover",file?:File)=>{
        if(!file)return;
        if(file.size>8*1024*1024){setError("ניתן להעלות תמונה עד 8MB");return;}
        setBusy(true);setError("");setNotice("");
        try{
            const data=new FormData();data.append("file",file);
            await request("/api/studio/upload/"+kind,{method:"POST",body:data});
            await refresh();setNotice("התמונה נוספה");
        }catch(e){setError(e instanceof Error?e.message:"ההעלאה נכשלה");}
        finally{setBusy(false);}
    };
    const remove=async(id:string)=>{
        if(!window.confirm("להסיר את התמונה מהכרטיס העסקי?"))return;
        setBusy(true);setError("");
        try{await request("/api/studio/upload/gallery/"+encodeURIComponent(id),{method:"DELETE"});await refresh();}
        catch(e){setError(e instanceof Error?e.message:"לא ניתן להסיר את התמונה");}
        finally{setBusy(false);}
    };
    const saveService=async(e:FormEvent)=>{
        e.preventDefault();setBusy(true);setError("");
        try{
            const base="/api/marketplace/listing/services";
            await request(base+(serviceForm.id?"/"+encodeURIComponent(serviceForm.id):""),{method:serviceForm.id?"PUT":"POST",body:JSON.stringify({name:serviceForm.name,description:serviceForm.description,price_cents:Math.round(Number(serviceForm.price||0)*100),duration_minutes:serviceForm.duration?Number(serviceForm.duration):null})});
            setServices(await request<ListedService[]>(base));setServiceForm({id:"",name:"",description:"",price:"",duration:""});setNotice("השירות נשמר");
        }catch(e){setError(e instanceof Error?e.message:"שמירת השירות נכשלה");}finally{setBusy(false);}
    };
    const archiveService=async(id:string)=>{
        if(!window.confirm("להסתיר את השירות מהכרטיס?"))return;
        try{await request("/api/marketplace/listing/services/"+encodeURIComponent(id),{method:"DELETE"});setServices(s=>s.filter(x=>x.id!==id));}
        catch(e){setError(e instanceof Error?e.message:"לא ניתן להסיר את השירות");}
    };
    const moderate=async(id:string,action:"approve"|"keep"|"delete")=>{
        if(action==="delete"&&!window.confirm("לדחות או להסיר את הביקורת הזו?"))return;
        setBusy(true);setError("");setNotice("");
        try{await request("/api/marketplace/my/reviews/"+encodeURIComponent(id)+(action==="delete"?"":"/"+action),{method:action==="delete"?"DELETE":"POST"});await refresh();setNotice("הביקורת עודכנה");}
        catch(e){setError(e instanceof Error?e.message:"לא ניתן לעדכן את הביקורת");}
        finally{setBusy(false);}
    };
    const resend=async()=>{
        setBusy(true);setError("");setNotice("");
        try{await request("/api/auth/resend-verification",{method:"POST"});setNotice("מייל האימות נשלח מחדש");}
        catch(e){setError(e instanceof Error?e.message:"לא ניתן לשלוח את מייל האימות");}
        finally{setBusy(false);}
    };
    const upgrade=async()=>{
        setBusy(true);setError("");
        try{await request("/api/marketplace/listing/upgrade",{method:"POST",body:JSON.stringify({tax_business_type:taxType||undefined})});await goToBizControl("/onboarding");}
        catch(e){setError(e instanceof Error?e.message:"לא ניתן לפתוח את היומן כרגע");}
        finally{setBusy(false);}
    };
    if(loading || !profile)return <main dir="rtl" style={{minHeight:"100vh",display:"grid",placeItems:"center",background:"var(--bf-bg)",color:"var(--bf-text)",padding:24}}><div style={card}>{error?<><p role="alert">{error}</p><Link href="/studio/login">חזרה להתחברות</Link></>:<p role="status">טוען את הכרטיס העסקי…</p>}</div></main>;
    const live=!!saved?.marketplace_visible;
    return <div dir="rtl" style={{minHeight:"100vh",background:"var(--bf-bg)",color:"var(--bf-text)"}}>
        <header style={{borderBottom:"1px solid var(--bf-line)",background:"var(--bf-surface)"}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,maxWidth:1160,margin:"auto",padding:"16px 20px"}}>
                <Link href="/" style={{fontWeight:850,fontSize:20,color:"var(--bf-text)",textDecoration:"none",display:"flex",alignItems:"center",gap:10}}><img src="/logo.png" alt="" style={{width:32,height:32,objectFit:"contain"}}/> BizFind <span style={{fontSize:12,fontWeight:600,color:"var(--bf-muted)"}}>לעסקים</span></Link>
                <button type="button" style={{...GLASS_BTN,padding:"8px 12px"}} onClick={()=>{clearStudioToken();window.location.assign("/studio/login");}}><LogOut size={16}/> יציאה</button>
            </div>
        </header>
        <main style={{maxWidth:1160,margin:"auto",padding:"24px 16px 32px"}}>
            <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:16,marginBottom:24}}>
                <div style={{display:"flex",alignItems:"center",gap:14,minWidth:0}}>
                    <div style={{width:60,height:60,borderRadius:14,background:"var(--bf-glass)",border:"1px solid var(--bf-line)",display:"grid",placeItems:"center",overflow:"hidden",flexShrink:0}}>{saved?.logo_url?<img src={imgUrl(saved.logo_url)} alt="" style={{width:"100%",height:"100%",objectFit:"contain"}}/>:<Building2 size={28}/>}</div>
                    <div><div style={{...muted,marginBottom:3}}>האזור העסקי שלי · מסלול חינמי</div><h1 style={{fontSize:"clamp(24px, 4vw, 32px)",fontWeight:850,margin:0}}>{saved?.name}</h1></div>
                </div>
                <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                    <span style={{...GLASS_BTN,padding:"8px 12px",fontSize:12}}><span style={{width:8,height:8,background:live?"#26935d":"#9ca3af",borderRadius:"50%"}}/>{live?"הכרטיס ציבורי":"טיוטה – לא פורסם"}</span>
                    {live&&<Link href={"/b/"+encodeURIComponent(profile.slug)} target="_blank" style={PRIMARY_BTN}>צפייה בכרטיס <ExternalLink size={16}/></Link>}
                </div>
            </div>
            {!profile.email_verified&&<div role="status" style={{...card,marginBottom:18}}><strong>יש לאמת את כתובת המייל לפרסום</strong><p style={{...muted,margin:"4px 0 0"}}>שלחנו קישור אימות בהרשמה. אפשר להכין את הכרטיס עכשיו; רק לאחר האימות ניתן לפרסם אותו או לפתוח יומן.</p><button type="button" disabled={busy} style={{...GLASS_BTN,marginTop:10}} onClick={resend}>שליחת מייל אימות מחדש</button></div>}
            <nav className="listing-nav" aria-label="אזור עסקי" style={{gap:8,borderBottom:"1px solid var(--bf-line)",paddingBottom:12,marginBottom:18}}>
                {tabs.map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>{setTab(id);setError("");setNotice("");}} aria-current={tab===id?"page":undefined} style={{...(tab===id?PRIMARY_BTN:GLASS_BTN),whiteSpace:"nowrap",padding:"10px 14px",boxShadow:"none",fontSize:13}}><Icon size={17}/>{label}</button>)}
            </nav>
            {error&&<div role="alert" style={{...card,borderColor:"#b45309",marginBottom:12}}>{error}</div>}
            {notice&&<div role="status" style={{...card,marginBottom:12,display:"flex",alignItems:"center",gap:8}}><CheckCircle2 size={18} color="#26935d"/>{notice}</div>}
            {tab==="info"&&<div className="listing-grid">
                <form style={card} onSubmit={save}>
                    <h2 style={title}>פרטי העסק</h2><p style={muted}>אלה הפרטים שלקוחות יראו בכרטיס הציבורי. אין צורך לפתוח יומן.</p>
                    <div className="listing-fields">{fields.map(x=><label key={x.key} style={{display:"grid",gap:6,fontSize:13,fontWeight:700}}>{x.label}<input style={GLASS_INPUT} type={x.type||"text"} value={String(profile[x.key]||"")} onChange={e=>change(x.key,e.target.value)} required={x.key==="name"} dir={x.type==="url"||x.type==="tel"?"ltr":undefined}/></label>)}</div>
                    <label style={{display:"grid",gap:6,fontSize:13,fontWeight:700,marginTop:16}}>אודות העסק<textarea rows={4} style={{...GLASS_INPUT,resize:"vertical"}} maxLength={600} value={profile.description} onChange={e=>change("description",e.target.value)}/></label>
                    <label style={{display:"grid",gap:6,fontSize:13,fontWeight:700,marginTop:16}}>שעות פעילות<textarea rows={3} placeholder="ראשון–חמישי 09:00–18:00" style={{...GLASS_INPUT,resize:"vertical"}} value={profile.hours} onChange={e=>change("hours",e.target.value)}/></label>
                    <label style={{display:"flex",alignItems:"center",gap:10,marginTop:20,fontWeight:700}}><input type="checkbox" checked={profile.marketplace_visible} disabled={!profile.email_verified} onChange={e=>change("marketplace_visible",e.target.checked)}/> פרסום הכרטיס בחיפוש BizFind</label>
                    <button style={{...PRIMARY_BTN,marginTop:16,opacity:busy?.6:1}} disabled={busy} type="submit">{busy?"שומר…":"שמירת פרטי הכרטיס"}</button>
                </form>
                <aside style={{display:"grid",gap:16,alignContent:"start"}}>
                    <section style={card}><p style={{...muted,marginTop:0}}>הכרטיס שלך במבט מהיר</p><div style={{border:"1px solid var(--bf-line)",borderRadius:14,overflow:"hidden"}}>
                        <div style={{height:110,background:"var(--bf-glass)",display:"grid",placeItems:"center",overflow:"hidden"}}>{saved?.cover_url?<img src={imgUrl(saved.cover_url)} alt="תמונת שער" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<Camera size={28} opacity={.4}/>}</div>
                        <div style={{padding:14}}><strong style={{fontSize:19}}>{saved?.name}</strong><p style={{...muted,display:"flex",gap:6,alignItems:"center"}}><MapPin size={14}/>{saved?.city||"טרם הוגדרה עיר"}</p>
                            {saved?.description&&<p style={{...muted,whiteSpace:"pre-line"}}>{saved.description}</p>}
                            <p style={{...muted,display:"flex",gap:6,alignItems:"center"}}><Phone size={14}/>{saved?.phone||"טרם הוגדר טלפון"}</p>
                            <p style={{...muted,display:"flex",gap:6,alignItems:"center"}}><Star size={14}/>{saved?.review_count?String(saved.rating?.toFixed(1)||"")+" · "+saved.review_count+" ביקורות":"אין עדיין ביקורות"}</p>
                        </div></div><button type="button" style={{...GLASS_BTN,marginTop:12,width:"100%",justifyContent:"center"}} onClick={()=>setTab("images")}><Images size={16}/> עריכת תמונות</button>
                    </section>
                    <section style={card}><CalendarDays size={24}/><h2 style={{...title,marginTop:10}}>רוצה גם לנהל תורים?</h2><p style={muted}>אפשר להוסיף יומן, קופה וניהול לקוחות באותו חשבון, בלי למלא את פרטי העסק שוב.</p><button type="button" style={PRIMARY_BTN} onClick={()=>setTab("upgrade")}>הצטרפות ל־BizControl ←</button></section>
                </aside>
            </div>}
            {tab==="images"&&<div className="listing-grid">
                <section style={card}><h2 style={title}>גלריית עבודות ותמונות</h2><p style={muted}>{gallery.length}/20 תמונות</p><label style={{...PRIMARY_BTN,display:"inline-flex",cursor:busy?"wait":"pointer"}}><Camera size={17}/> העלאת תמונה<input hidden type="file" accept="image/*" disabled={busy||gallery.length>=20} onChange={e=>{void upload("gallery",e.target.files?.[0]);e.currentTarget.value="";}}/></label>
                    <div className="listing-gallery">{gallery.map(photo=><div key={photo.id} style={{position:"relative",border:"1px solid var(--bf-line)",borderRadius:12,overflow:"hidden",minHeight:120,background:"var(--bf-glass)"}}><img src={imgUrl(photo.url)} alt={photo.caption||"תמונת עסק"} style={{width:"100%",height:150,objectFit:"contain"}}/><button type="button" aria-label="הסרת תמונה" disabled={busy} onClick={()=>remove(photo.id)} style={{...GLASS_BTN,position:"absolute",top:5,left:5,padding:6}}><X size={16}/></button></div>)}</div>
                    {!gallery.length&&<p style={{...muted,textAlign:"center",padding:"30px 0"}}>עדיין אין תמונות. העלו תמונה ראשונה כדי להציג את העבודה שלכם.</p>}
                </section><aside style={card}><h2 style={title}>לוגו ותמונת שער</h2>{(["logo","cover"] as const).map(k=><div key={k} style={{marginBottom:20}}><p style={muted}>{k==="logo"?"לוגו":"תמונת שער"}</p><div style={{height:100,background:"var(--bf-glass)",display:"grid",placeItems:"center",borderRadius:12,overflow:"hidden"}}>{profile[k==="logo"?"logo_url":"cover_url"]?<img src={imgUrl(profile[k==="logo"?"logo_url":"cover_url"])} alt={k==="logo"?"לוגו":"שער"} style={{width:"100%",height:"100%",objectFit:"contain"}}/>:<Camera size={24}/>}</div><label style={{...GLASS_BTN,marginTop:8,justifyContent:"center",cursor:"pointer"}}>העלאה <input hidden type="file" accept="image/*" disabled={busy} onChange={e=>{void upload(k,e.target.files?.[0]);e.currentTarget.value="";}}/></label></div>)}</aside>
            </div>}
            {tab==="services"&&<div className="listing-grid"><section style={card}><h2 style={title}>שירותים ומחירים</h2><p style={muted}>השירותים מוצגים בכרטיס העסקי בלבד. לא פתוחות הזמנות אונליין.</p>{services.length===0?<p style={muted}>עדיין אין שירותים להצגה.</p>:services.map(x=><article key={x.id} style={{...GLASS_CARD,padding:14,marginTop:10}}><strong>{x.name}</strong>{x.description&&<p style={muted}>{x.description}</p>}<p style={muted}>{x.price_cents>0?"₪"+x.price_cents/100:"מחיר בתיאום מול העסק"}{x.duration_minutes?" · "+x.duration_minutes+" דקות":""}</p><div style={{display:"flex",gap:8}}><button type="button" style={GLASS_BTN} onClick={()=>setServiceForm({id:x.id,name:x.name,description:x.description,price:x.price_cents?String(x.price_cents/100):"",duration:x.duration_minutes?String(x.duration_minutes):""})}>עריכה</button><button type="button" style={GLASS_BTN} onClick={()=>archiveService(x.id)}>הסתרה</button></div></article>)}</section>
                <form style={card} onSubmit={saveService}><h2 style={title}>{serviceForm.id?"עריכת שירות":"הוספת שירות"}</h2><div style={{display:"grid",gap:12}}><label>שם השירות<input style={GLASS_INPUT} value={serviceForm.name} required minLength={2} onChange={e=>setServiceForm(f=>({...f,name:e.target.value}))}/></label><label>תיאור<textarea style={GLASS_INPUT} value={serviceForm.description} onChange={e=>setServiceForm(f=>({...f,description:e.target.value}))}/></label><label>מחיר בש״ח (לא חובה)<input style={GLASS_INPUT} type="number" min="0" step="0.01" value={serviceForm.price} onChange={e=>setServiceForm(f=>({...f,price:e.target.value}))}/></label><label>משך בדקות (לא חובה)<input style={GLASS_INPUT} type="number" min="5" max="480" value={serviceForm.duration} onChange={e=>setServiceForm(f=>({...f,duration:e.target.value}))}/></label><button style={PRIMARY_BTN} disabled={busy} type="submit">שמירת שירות</button></div></form></div>}
            {tab==="stats"&&<section style={card}><h2 style={title}>חשיפה וביקורות</h2><p style={muted}>נתוני הכרטיס בפועל, ללא הערכות.</p><div className="listing-metrics">{[{label:"צפיות ב־7 ימים",value:stats?.views.last_7_days,icon:Eye},{label:"צפיות ב־30 ימים",value:stats?.views.last_30_days,icon:Eye},{label:"מועדפים",value:stats?.favorites_count,icon:Heart},{label:"ביקורות",value:profile.review_count,icon:Star}].map(({label,value,icon:Icon})=><div key={label} style={{...GLASS_CARD,padding:18,borderRadius:12}}><Icon size={20}/><div style={{fontWeight:850,fontSize:26,margin:"10px 0 2px"}}>{value??"—"}</div><div style={muted}>{label}</div></div>)}</div><h3 style={{...title,marginTop:24}}>ביקורות לטיפול</h3>{reviews===null?<p style={muted}>נתוני הביקורות אינם זמינים כרגע.</p>:reviews.length===0?<p style={muted}>אין ביקורות שממתינות לטיפול.</p>:reviews.map(r=><article key={r.id} style={{...GLASS_CARD,padding:14,marginTop:10}}><strong>{r.client_name}</strong><span style={{marginInlineStart:10}}>{r.rating}/5</span>{r.comment&&<p style={muted}>{r.comment}</p>}<div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><button type="button" disabled={busy} onClick={()=>moderate(r.id,r.is_approved?"keep":"approve")} style={PRIMARY_BTN}>{r.is_approved?"השארת הביקורת":"אישור לפרסום"}</button><button type="button" disabled={busy} onClick={()=>moderate(r.id,"delete")} style={GLASS_BTN}>הסרה</button></div></article>)}</section>}
            {tab==="upgrade"&&<div className="listing-grid"><section style={card}><CalendarDays size={26}/><h2 style={{...title,marginTop:12}}>הצטרפות ל־BizControl</h2><p style={muted}>{profile.trial_used?"הכרטיס החינמי פעיל. אפשר לחדש את היומן באותו חשבון.":"הכרטיס, התמונות, הביקורות ופרטי ההתחברות נשארים כפי שהם. אפשר להוסיף יומן, קופה וניהול העסק במסגרת ניסיון ללא כרטיס אשראי."}</p>
                {profile.trial_used?<div style={{...GLASS_CARD,padding:14}}><h3 style={{fontSize:16,fontWeight:800,margin:"0 0 8px"}}>חידוש מסלול BizControl</h3><p style={muted}>תקופת הניסיון כבר נוצלה. היומן והנתונים שלכם נשמרים. לחידוש המנוי, פנו לשירות הלקוחות. הגישה תחודש לאחר אישור התשלום.</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><a href="https://wa.me/972528518805" target="_blank" rel="noopener noreferrer" style={{...PRIMARY_BTN,textDecoration:"none"}}>חידוש דרך WhatsApp</a><a href="mailto:ncbilutattoo@gmail.com" style={{...GLASS_BTN,textDecoration:"none"}}>חידוש במייל</a></div></div>:<>
                {trialDays!==null&&<p style={{fontWeight:700}}>{trialDays} ימים חינם</p>}
                {!confirmUpgrade?<button type="button" style={PRIMARY_BTN} disabled={!profile.email_verified||trialDays===null} onClick={()=>setConfirmUpgrade(true)}>פתיחת יומן ומערכת ניהול</button>:<div style={{...GLASS_CARD,padding:14}}><p>להתחיל עכשיו את חודש הניסיון? לא יתבצע חיוב.</p>{!profile.tax_business_type&&<label style={{display:"block",marginBottom:12}}>סיווג העסק לצורך מע״מ<select aria-label="סיווג העסק לצורך מע״מ" style={GLASS_INPUT} value={taxType} onChange={e=>setTaxType(e.target.value)} required><option value="">בחרו את סוג העוסק</option><option value="osek_patur">עוסק פטור</option><option value="osek_murshe">עוסק מורשה</option><option value="chevra_baam">חברה בע״מ</option></select></label>}<div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" style={PRIMARY_BTN} disabled={busy||(!profile.tax_business_type&&!taxType)} onClick={upgrade}>אישור והתחלה</button><button type="button" style={GLASS_BTN} onClick={()=>setConfirmUpgrade(false)}>ביטול</button></div></div>}
                </>}
                {!profile.email_verified&&<p style={muted}>נדרש אימות מייל לפני השדרוג.</p>}</section>
                <section style={card}><Megaphone size={26}/><h2 style={{...title,marginTop:12}}>קידום ממומן</h2><p style={muted}>הכרטיס נשאר חינם. ניתן יהיה לבחור קידום נפרד בתוצאות החיפוש, עם סימון ממומן ברור. השירות עדיין אינו פעיל, ואין אפשרות לבצע חיוב.</p><span style={{...GLASS_BTN,display:"inline-flex",cursor:"default"}}>בקרוב</span></section></div>}
        </main>
        <style>{".listing-nav{display:flex;flex-wrap:wrap}.listing-grid{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:16px;align-items:start}.listing-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.listing-gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:16px}.listing-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}@media(max-width:700px){.listing-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.listing-nav button{justify-content:center;white-space:normal!important}.listing-grid,.listing-fields{grid-template-columns:minmax(0,1fr)}.listing-metrics,.listing-gallery{grid-template-columns:repeat(2,minmax(0,1fr))}}"}</style>
    </div>;
}
