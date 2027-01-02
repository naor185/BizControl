"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { API, imgUrl } from "@/lib/api";
import MarketplaceCard, { type StudioCard } from "@/components/MarketplaceCard";
import { ArrowLeft, ChevronLeft, ChevronRight, LoaderCircle, LocateFixed, MapPin, Search, X } from "lucide-react";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import { usePlatformTheme } from "@/lib/usePlatformTheme";
import styles from "./home.module.css";

const DEFAULT_SLIDES = [
    { url: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=1400&q=85", label: "מסעדות ואוכל" },
    { url: "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=1400&q=85", label: "ספא וטיפולים" },
    { url: "https://images.unsplash.com/photo-1518611012118-696072aa579a?w=1400&q=85", label: "פילאטיס וכושר" },
    { url: "https://images.unsplash.com/photo-1487530811015-780d4c13f2e3?w=1400&q=85", label: "פרחים ומתנות" },
    { url: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=1400&q=85", label: "תזונה בריאה" },
    { url: "https://images.unsplash.com/photo-1546833998-877b37c2e5c6?w=1400&q=85", label: "מסעדות בשר" },
    { url: "https://images.unsplash.com/photo-1528360983277-13d401cdc186?w=1400&q=85", label: "טיפול ורפואה" },
    { url: "https://images.unsplash.com/photo-1553530666-ba11a7da3888?w=1400&q=85", label: "בריאות ואנרגיה" },
];

interface Category { id: string; label: string; icon: string; color: string; count: number; }
interface HeroProps {
    q: string; city: string; setQ: (v: string) => void; setCity: (v: string) => void;
    locating: boolean; onLocate: () => void; onSearch: () => void;
}
function HeroSection({q,city,setQ,setCity,locating,onLocate,onSearch}: HeroProps) {
    const [slides,setSlides] = useState(DEFAULT_SLIDES);
    const [current,setCurrent] = useState(0);
    const [paused,setPaused] = useState(false);
    const [loaded,setLoaded]=useState<Record<string,boolean>>({});
    const words = usePlatformTheme().bizfind;
    useEffect(() => {
        fetch(`${API}/api/marketplace/hero-slides`).then(r => r.ok ? r.json() : null)
            .then((data: { url: string; label: string }[] | null) => {
                if (Array.isArray(data) && data.length > 0) {
                    setSlides(data.map(s => ({ ...s, url: imgUrl(s.url) })));
                    setCurrent(0);
                }
            }).catch(() => {});
    }, []);
    useEffect(() => {
        if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const t=setInterval(() => setCurrent(c => (c+1)%slides.length), 6500);
        return () => clearInterval(t);
    }, [paused,slides.length]);
    return <section className={styles.hero} aria-labelledby="home-title">
        <div className={styles.heroCopy}>
            <p className={styles.eyebrow}><MapPin size={16} aria-hidden /> {words?.hero_badge || "כל מה שקרוב אליך"}</p>
            <h1 id="home-title"><span>{words?.hero_title_dim || "מוצאים את המקום הנכון,"}</span> {words?.hero_title || "וקובעים תור בקלות."}</h1>
            <p className={styles.subtitle}>{words?.hero_subtitle || "גלו עסקים מקומיים, השוו אפשרויות וקבעו תורים אונליין במקום אחד."}</p>
            <form className={styles.searchBox} role="search" onSubmit={e => { e.preventDefault(); onSearch(); }}>
                <label className={styles.field}><span>מה מחפשים?</span><div><Search size={20} aria-hidden/><input aria-label="חיפוש שירות או עסק" value={q} onChange={e => setQ(e.target.value)} placeholder="למשל קעקועים, מספרה, ספא" /></div></label>
                <label className={styles.field}><span>איפה?</span><div><MapPin size={20} aria-hidden/><input aria-label="עיר" value={city} onChange={e => setCity(e.target.value)} placeholder="עיר או אזור" /><button type="button" className={styles.locationButton} onClick={onLocate} disabled={locating} aria-label="מצא את המיקום שלי" title="מצא את המיקום שלי">{locating ? <LoaderCircle className={styles.spin} size={19} aria-hidden/> : <LocateFixed size={19} aria-hidden/>}</button></div></label>
                <button type="submit" className={styles.searchButton}><Search size={19} aria-hidden/> חיפוש</button>
            </form>
            <p className={styles.searchHint}>אפשר גם לבחור קטגוריה ולגלות עסקים חדשים.</p>
        </div>
        <div className={styles.heroMedia} data-has-photo={Boolean(loaded[slides[current]?.url])} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)}>
            <div className={styles.mediaFallback} aria-hidden="true"><span><MapPin size={44}/></span><strong>לגלות את העיר מחדש</strong><small>BizFind</small></div>{slides.map((s,i) => <img key={i} src={s.url} alt="" aria-hidden="true" data-loaded={Boolean(loaded[s.url])} ref={node=>{if(node?.complete&&node.naturalWidth>0&&!loaded[s.url])setLoaded(p=>({...p,[s.url]:true}));}} className={i===current?styles.slideActive:styles.slide} onLoad={()=>setLoaded(p=>({...p,[s.url]:true}))} onError={e=>{e.currentTarget.style.visibility="hidden";}}/>)}
            <div className={styles.mediaShade}/>
            <div className={styles.mediaFooter}>
                <span>{slides[current]?.label}</span>
                {slides.length>1&&<div className={styles.slideControls}>
                    <button type="button" onClick={() => {setCurrent(c=>(c-1+slides.length)%slides.length);setPaused(true);}} aria-label="התמונה הקודמת"><ChevronRight size={19}/></button>
                    <button type="button" onClick={() => {setCurrent(c=>(c+1)%slides.length);setPaused(true);}} aria-label="התמונה הבאה"><ChevronLeft size={19}/></button>
                </div>}
            </div>
            {slides.length>1&&<button type="button" className={styles.carouselPause} onClick={() => setPaused(v=>!v)}>{paused?"הפעל מצגת":"השהה מצגת"}</button>}
        </div>
    </section>;
}
export default function HomePage() {
    const [studios,setStudios] = useState<StudioCard[]>([]);
    const [categories,setCategories] = useState<Category[]>([]);
    const [q,setQ] = useState("");
    const [city,setCity] = useState("");
    const [selectedType,setSelectedType] = useState("");
    const [loading,setLoading] = useState(true);
    const [initialLoaded,setInitialLoaded] = useState(false);
    const [locating,setLocating] = useState(false);
    const [error,setError] = useState(false);
    const [locationError,setLocationError] = useState("");
    const [hasMoreCategories,setHasMoreCategories] = useState(false);
    const queryId = useRef(0);
    const resultsRef = useRef<HTMLElement>(null);
    const load = useCallback(async (sq:string,sc:string,st:string) => {
        const id=++queryId.current;
        setLoading(true);setError(false);
        try {
            const p=new URLSearchParams();
            if(sq.trim())p.set("q",sq.trim());if(sc.trim())p.set("city",sc.trim());if(st)p.set("business_type",st);
            const r=await fetch(`${API}/api/marketplace?${p}`);
            if(!r.ok)throw new Error("marketplace");
            const d=await r.json();
            if(id===queryId.current)setStudios(Array.isArray(d.studios)?d.studios:[]);
        } catch {if(id===queryId.current){setStudios([]);setError(true);}}
        finally {if(id===queryId.current){setLoading(false);setInitialLoaded(true);}}
    },[]);
    useEffect(()=>{
        fetch(`${API}/api/marketplace/categories`).then(r=>r.json()).then(d=>setCategories(Array.isArray(d)?d:[])).catch(()=>{});
        const savedCity=localStorage.getItem("bizfind_city")||"";
        if(savedCity)setCity(savedCity);
    },[]);
    useEffect(()=>{const t=setTimeout(()=>{void load(q,city,selectedType);},300);return()=>clearTimeout(t);},[q,city,selectedType,load]);
    const locateMe=()=>{
        setLocationError("");
        if(!navigator.geolocation){setLocationError("המיקום לא זמין. אפשר להקליד עיר.");return;}
        setLocating(true);
        navigator.geolocation.getCurrentPosition(async pos=>{
            try {
                const r=await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&format=json`);
                const d=await r.json(), c=d.address?.city||d.address?.town||d.address?.village||"";
                if(c){setCity(c);localStorage.setItem("bizfind_city",c);}
                else setLocationError("לא נמצאה עיר. אפשר להקליד ידנית.");
            }catch{setLocationError("לא הצלחנו לקבל את המיקום. אפשר להקליד עיר.");}
            finally{setLocating(false);}
        },()=>{setLocating(false);setLocationError("המיקום לא זמין. אפשר להקליד עיר.");});
    };
    const isSearching=!!(q.trim()||city.trim()||selectedType);
    const selectType=(id:string)=>setSelectedType(prev=>prev===id?"":id);
    const clear=()=>{setQ("");setCity("");setSelectedType("");};
    const onSearch=()=>{void load(q,city,selectedType);resultsRef.current?.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});};
    return <div dir="rtl" className={styles.home}>
        <header className={styles.header}><div className={styles.navInner}>
            <Link href="/" className={styles.wordmark} aria-label="BizFind דף הבית"><img src="/logo.png" alt="" /><span>Biz<span>Find</span></span></Link>
            <nav aria-label="תפריט ראשי" className={styles.navLinks}><Link href="/explore">גלה עסקים</Link><Link href="/me">האזור שלי</Link><Link href="/for-business">לעסקים</Link></nav>
            <Link href="/studio/login" className={styles.ownerLink}>כניסת עסקים <ArrowLeft size={15} aria-hidden/></Link>
        </div></header>
        <main className={styles.container} id="main">
            <HeroSection q={q} city={city} setQ={setQ} setCity={setCity} locating={locating} onLocate={locateMe} onSearch={onSearch}/>
            {locationError&&<p role="status" className={styles.status}>{locationError}</p>}
            {categories.length>0&&<section className={styles.section} aria-labelledby="categories-title">
                <div className={styles.sectionHeading}><div><p className={styles.kicker}>גלה לפי תחום</p><h2 id="categories-title">מה בא לך היום?</h2></div>
                {categories.length>8&&<button className={styles.textButton} onClick={()=>setHasMoreCategories(v=>!v)} aria-expanded={hasMoreCategories}>{hasMoreCategories?"פחות קטגוריות":"כל הקטגוריות"} <ChevronLeft size={17} aria-hidden/></button>}</div>
                <div className={styles.categories}>{(hasMoreCategories?categories:categories.slice(0,8)).map(c=><button key={c.id} type="button" className={styles.category} aria-pressed={selectedType===c.id} onClick={()=>selectType(c.id)}><span className={styles.categoryIcon}><BusinessTypeIcon name={c.icon} size={26} strokeWidth={1.7}/></span><strong>{c.label}</strong><span>{c.count} עסקים</span></button>)}</div>
            </section>}
            <section ref={resultsRef} className={styles.section} aria-labelledby="results-title">
                <div className={styles.sectionHeading}><div><p className={styles.kicker}>מקומות שכדאי להכיר</p><h2 id="results-title">{isSearching?`${studios.length} תוצאות`:"עסקים מומלצים"}</h2></div><Link className={styles.textButton} href="/explore">כל העסקים <ChevronLeft size={17} aria-hidden/></Link></div>
                {isSearching&&<div className={styles.chips}>{q&&<Chip label={q} onRemove={()=>setQ("")}/>}
                    {city&&<Chip label={city} onRemove={()=>setCity("")}/>}
                    {selectedType&&<Chip label={categories.find(c=>c.id===selectedType)?.label||selectedType} onRemove={()=>setSelectedType("")}/>}
                    <button type="button" onClick={clear} className={styles.textButton}>ניקוי סינון</button></div>}
                <div aria-busy={loading} aria-live="polite">
                    {loading&&<p role="status" className={styles.status}><LoaderCircle className={styles.spin} size={20} aria-hidden/> טוען עסקים…</p>}
                    {!loading&&error&&<div className={styles.empty}><p>לא הצלחנו לטעון את העסקים כרגע.</p><button type="button" className={styles.textButton} onClick={()=>void load(q,city,selectedType)}>נסה שוב</button></div>}
                    {!loading&&!error&&initialLoaded&&studios.length===0&&<div className={styles.empty}><Search size={30} aria-hidden/><p>לא נמצאו עסקים לפי החיפוש.</p>{isSearching&&<button className={styles.textButton} onClick={clear}>ניקוי פילטרים</button>}</div>}
                    <div className={styles.cardGrid}>{studios.map(s=><MarketplaceCard key={s.id} s={s} onRemoved={()=>setStudios(prev=>prev.filter(v=>v.id!==s.id))}/>)}</div>
                </div>
            </section>
        </main>
    </div>;
}
function Chip({label,onRemove}:{label:string;onRemove:()=>void}) {return <span className={styles.chip}>{label}<button type="button" aria-label={`הסר סינון ${label}`} onClick={onRemove}><X size={15}/></button></span>;}

