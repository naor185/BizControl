"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, BarChart3, BellRing, CalendarDays, Check, ChevronLeft, Contact, CreditCard, Gift, HeartHandshake, LayoutDashboard, MapPin, MessageCircle, Pause, Play, Receipt, Search, Sparkles, Store, Users, Zap } from "lucide-react";
import { BIZFIND, JOIN_URL } from "@/lib/site";

const steps = [
 {icon:CalendarDays,label:"יומן ותורים",title:"יום עבודה בשליטה",sub:"קביעה · זמינות",detail:"תורים אונליין, זמינות, תורים חוזרים, רשימת המתנה, שיעורים ומנויים, סנכרון גוגל.",color:"sky"},
 {icon:Contact,label:"לקוחות ולידים",title:"כל לקוח במקום אחד",sub:"CRM · פניות",detail:"כרטיס לקוח, היסטוריה, תמונות, הערות, הצהרות בריאות ופניות מהערוצים המחוברים.",color:"aqua"},
 {icon:Users,label:"צוות",title:"הצוות מסונכרן",sub:"ניהול · הרשאות",detail:"משמרות, נוכחות, הרשאות, משימות, יעדים, שכר וזמינות לכל איש צוות.",color:"sky"},
 {icon:MessageCircle,label:"הודעות",title:"תקשורת מסודרת",sub:"WhatsApp · מייל",detail:"הודעות ללקוחות בערוצים שהעסק חיבר, עם תבניות ותפוצה לפי קבוצה.",color:"aqua"},
 {icon:CreditCard,label:"קופה ותשלומים",title:"התשלום נרשם",sub:"מכירות · מקדמות",detail:"קופה, ניהול מלאי, שירותים, מקדמות, קישורי תשלום וקבלות.",color:"indigo"},
 {icon:Zap,label:"אוטומציות",title:"הפעולות קורות בזמן",sub:"תהליכים חכמים",detail:"אישורים, שינויים, ביטולים, הודעות לאחר טיפול, מקדמות והצטרפות למועדון.",color:"aqua"},
 {icon:BarChart3,label:"פיננסים ודוחות",title:"תמונה ברורה של העסק",sub:"הכנסות · הוצאות",detail:"דוחות, חשבוניות ספק, הוצאות, התחייבויות ותובנות עסקיות.",color:"sky"},
 {icon:BellRing,label:"תזכורות",title:"מזכירים לפני התור",sub:"לפי הגדרת העסק",detail:"תזכורות מראש וביום התור, בהתאם להגדרות ולערוץ המחובר.",color:"sky"},
 {icon:Gift,label:"מועדון לקוחות",title:"מתגמלים לקוחות",sub:"נקודות · הטבות",detail:"נקודות, קאשבק לפי הגדרה, קופונים, כרטיסי מתנה וכרטיס מועדון דיגיטלי.",color:"gold"},
 {icon:HeartHandshake,label:"שימור לקוחות",title:"נותנים סיבה לחזור",sub:"יום הולדת · הטבות",detail:"הטבות יום הולדת, הזמנה למועדון, יתרת נקודות ותפוצה לפי קבוצות.",color:"aqua"},
] as const;

export default function MotionHero(){
 const [active,setActive]=useState(0);
 const [playing,setPlaying]=useState(false);
 const [visible,setVisible]=useState(true);
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
   const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
   const sync=()=>setPlaying(!reduced.matches);
   sync();reduced.addEventListener("change",sync);
   const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting),{threshold:0.2});
   if(ref.current)observer.observe(ref.current);
   return ()=>{observer.disconnect();reduced.removeEventListener("change",sync)};
 },[]);
 useEffect(()=>{
   if(!playing||!visible)return;
   const timer=window.setInterval(()=>setActive(s=>(s+1)%steps.length),3300);
   return ()=>window.clearInterval(timer);
 },[playing,visible]);
 const step=steps[active];
 const Icon=step.icon;
 return <section className="m-hero" aria-labelledby="m-title">
  <div className="m-grid s-wrap">
   <div className="m-copy">
    <div className="m-hero-brand"><span className="m-brand-wordmark"><img src="/logo.png" alt="Biz Control"/></span><span className="m-brand-tagline">מערכת שתעשה לך סדר בעסק.</span></div>
    <h1 id="m-title">העסק שלך. מערכת אחת.<br/><em>שליטה מלאה בהכול.</em></h1>
    <p>BizControl היא מערכת חכמה לניהול עסקי שירות עם כלי AI, מעסק של אדם אחד ועד עסק עם צוות שלם. יומן ותורים, לקוחות, צוות, קופה ותשלומים, סריקת קבלות, אוטומציות ומועדון לקוחות. הכול מחובר, פשוט ונוח, כדי שתוכלו להתמקד בצמיחת העסק.</p>
    <div className="m-actions">
     <a href={JOIN_URL} className="m-button m-primary">מתחילים 30 יום בחינם <ArrowLeft size={19} aria-hidden/></a>
     <a href="#m-product" className="m-button m-outline">הכירו את המערכת <ArrowDown size={18} aria-hidden/></a>
    </div>
    <div className="m-promise"><span><Check size={15}/> בלי כרטיס אשראי</span><span><Check size={15}/> בלי התחייבות</span><span><Check size={15}/> בעברית</span></div>
   </div>
   <div className="m-motion" data-playing={playing && visible} ref={ref} aria-label="מעגל יכולות BizControl – המחשה אינטראקטיבית">
    <div className="m-motion-top"><button className="m-pause" onClick={()=>setPlaying(p=>!p)} aria-label={playing?"השהיית אנימציה":"הפעלת אנימציה"}>{playing?<Pause size={15}/>:<Play size={15}/>}</button></div>
    <div className="m-stage">
      <div className="m-orbit m-orbit-a"/><div className="m-orbit m-orbit-b"/><div className="m-orbit m-orbit-c"/>
      <div className="m-atom-orbit" aria-hidden="true"><span className="m-atom-satellite"/></div><div className="m-hub" aria-label="מרכז השליטה של BizControl"><div className="m-hub-ripple"/><div className="m-hub-face"><img src="/logo.png" alt="BizControl"/></div></div>
      {steps.map((s,i)=>{const I=s.icon;return <button key={s.label} type="button" className={`m-node m-node-${i} ${active===i?"is-active":""}`} style={{"--m-node-angle": `${i*36-90}deg`} as CSSProperties} aria-label={s.label} aria-pressed={active===i} onClick={()=>{setActive(i);setPlaying(false)}}><span className="m-node-icon"><I size={22} aria-hidden/></span><span><b>{s.label}</b><small>{s.sub}</small></span></button>})}
    </div>
    <div className="m-event" key={step.label}><span className="m-event-icon"><Icon size={23}/></span><div><b>{step.title}</b><small>{step.detail}</small></div><span className="m-event-check"><Check size={18}/></span></div>
    <div className="m-motion-bottom"><span>לחצו על יכולת כדי לגלות עוד</span><span className="m-orbit-count">{String(active+1).padStart(2,"0")} / {steps.length}</span></div><div className="m-orbit-legend" aria-label="כל היכולות">{steps.map((s,i)=><button key={s.label} type="button" aria-pressed={active===i} onClick={()=>{setActive(i);setPlaying(false)}}>{s.label}</button>)}</div>
   </div>
  </div>
  <div className="m-rail s-wrap"><span><CalendarDays/> יומן ותורים</span><span><CreditCard/> קופה ותשלומים</span><span><Users/> ניהול צוות</span><span><Gift/> מועדון לקוחות</span><span><LayoutDashboard/> תובנות עסקיות</span></div>
 </section>
}

const products=[
 {icon:CalendarDays, title:"יום עבודה מסודר.", name:"יומן וקביעת תורים",asset:"calendar", text:"ראו מי מגיע, מי פנוי ומה צריך לקרות היום. לקוחות יכולים לקבוע תור אונליין לפי זמינות ושירות.", bullets:["יומן לפי איש צוות ושירות","הפסקות, משימות ותורים חוזרים","תזכורות ואישורי תור לפי הגדרה"], rows:[["יומן","יום / שבוע / חודש"],["זמינות הצוות","ניהול שעות עבודה"],["קביעת אונליין","לפי שירות ונותן שירות"]]},
 {icon:CreditCard,title:"מכירה בלי בלגן.",name:"קופה ופיננסים",asset:"pos",text:"מצלמים קבלה. המערכת עושה סדר. רכזו הכנסות, הוצאות ומסמכים, ושלחו דוח לרואה החשבון בלחיצה. דוחות שעות ושכר של הצוות ניתנים לשליחה אוטומטית לפי הגדרה.",bullets:["שירותים ומוצרים בקופה","תשלומים, מקדמות וקבלות","סריקת קבלות ושליחת דוחות"],rows:[["קופה","שירותים ומוצרים"],["מקדמות","שיוך לתור"],["פיננסים","הכנסות והוצאות"]]},
 {icon:Users,title:"כל לקוח במקום אחד.",name:"לקוחות ומועדון",asset:"clients",text:"היסטוריית לקוח, תמונות, הערות ותשלומים. בנו מערכת יחסים מתמשכת בעזרת נקודות, הטבות וכרטיסי מתנה.",bullets:["כרטיס לקוח והיסטוריה","מועדון נקודות וקופונים","כרטיסי מתנה"],rows:[["כרטיס לקוח","היסטוריית ביקורים"],["מועדון","נקודות והטבות"],["Gift Card","כרטיסי מתנה"]]},
 {icon:Sparkles,title:"תמונה ברורה של העסק.",name:"לוח בקרה וויקי",asset:"dashboard",text:"קבלו מבט על ההכנסות, התורים והדברים שדורשים טיפול. ויקי עוזרת לזהות את המשימות החשובות.",bullets:["לוח הכנסות ותפוסה","מעקב בקשות ותשלומים","המלצות לפעולות"],rows:[["לוח בקרה","מבט על העסק"],["ממתין לטיפול","תורים ותשלומים"],["ויקי","המלצות עסקיות"]]},
 {icon:BarChart3,title:"רואים את התמונה המלאה.",name:"אנליטיקה",asset:"analytics",text:"מעקב אחר הכנסות, תורים ומגמות לאורך זמן על בסיס פעילות העסק.",bullets:["הכנסות לפי חודש","שווי ממוצע לתור","מגמות לאורך זמן"]},
 {icon:Users,title:"כל הצוות מסונכרן.",name:"ניהול צוות",asset:"team",text:"מרכז העובדים מחבר בין אנשי הצוות, הרשאות, משימות, נוכחות וסידור עבודה.",bullets:["אנשי צוות ותפקידים","משמרות ונוכחות","ניהול משימות והרשאות"]},
 {icon:BellRing,title:"העסק מתקשר בזמן.",name:"הודעות ואוטומציות",asset:"messages",text:"מגדירים אישורי תורים, תזכורות והודעות אוטומטיות לפי ההגדרות והחיבורים של העסק.",bullets:["תבניות הודעות","אישור ותזכורת לתור","התאמת הודעה לעסק"]},
 {icon:Gift,title:"לקוחות חוזרים.",name:"מועדון לקוחות",asset:"loyalty",text:"מרכזים חברי מועדון, נקודות ויתרות במקום אחד.",bullets:["חברי מועדון פעילים","יתרות נקודות","מעקב פעילות"]},
 {icon:Receipt,title:"כל התשלומים במקום אחד.",name:"תשלומים",asset:"payments",text:"עוקבים אחר תשלומים שנרשמו במערכת ומסכמים פעילות לפי תקופות.",bullets:["חלוקה לפי אמצעי תשלום","היסטוריית תשלומים","סיכום הכנסות"]},
 {icon:Store,title:"השירותים שלכם, מסודרים.",name:"קטלוג שירותים",asset:"services",text:"עורכים שירותים, משך טיפול ומחיר מתוך הקטלוג של העסק.",bullets:["קטלוג שירותים","מחירים וזמני טיפול","ניהול קטגוריות"]},
] as const;

export function ProductExplorer(){
 const [selected,setSelected]=useState(0);const p=products[selected];
 return <section id="m-product" className="m-product s-wrap" aria-labelledby="m-product-title">
   <div className="m-section-intro"><span className="m-overline">מערכת אחת. כל הכלים.</span><h2 id="m-product-title">העסק עובד טוב יותר<br/>כשהכל מחובר.</h2><p>לא צריך לעבור בין יומן, הודעות, קופה וקבצים. בחרו מה הכי חשוב לכם וגלו איך זה עובד.</p></div>
   <div className="m-product-tabs" role="tablist" aria-label="יכולות המערכת" onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault(); const next=(selected+(e.key==="ArrowLeft"?1:-1)+products.length)%products.length;setSelected(next);(e.currentTarget.children[next] as HTMLElement).focus()}}}>{products.map((v,i)=><button key={v.name} id={`m-product-tab-${i}`} role="tab" aria-controls="m-product-panel" aria-selected={i===selected} tabIndex={i===selected?0:-1} onClick={()=>setSelected(i)}><v.icon size={20}/>{v.name}</button>)}</div>
   <div className="m-product-panel" id="m-product-panel" role="tabpanel" aria-labelledby={`m-product-tab-${selected}`} key={p.name}><div className="m-product-info"><span className="m-overline">{p.name}</span><h3>{p.title}</h3><p>{p.text}</p><ul>{p.bullets.map(b=><li key={b}><Check size={18}/>{b}</li>)}</ul><Link href="/features" className="m-text-link">לכל היכולות <ArrowLeft size={18}/></Link></div><figure className="m-real-product"><picture><source media="(max-width:600px)" srcSet={`/site/${p.asset}-phone.webp`}/><img src={`/site/${p.asset}-desktop.webp`} alt={`צילום מסך של ${p.name} במערכת BizControl`} loading="lazy" decoding="async"/></picture><figcaption>צילום מהמערכת · נתוני המחשה בלבד</figcaption></figure></div></section>
}
export function TwoRoutes(){
 return <section className="m-routes s-wrap" aria-label="BizFind"><div className="m-section-intro"><span className="m-overline">BizFind</span><h2>לקוחות חדשים<br/>מתחילים כאן.</h2><p>BizFind היא פלטפורמת החשיפה שלנו, שמחברת את העסק שלכם עם אנשים שמחפשים את השירות שלכם. לקוחות יכולים להזמין תור עצמאית לפי הזמינות וההגדרות שבחרתם.</p></div><div className="m-route-grid">
 <article className="m-route m-route-blue"><span className="m-route-tag"><Store size={18}/> לבעלי עסקים</span><h3>העסק שלכם.<br/>העולם יכול למצוא אותו.</h3><p>פתחו כרטיס עסקי בחינם, ללא חיוב, עם שירותים, תמונות, שעות פעילות וביקורות. כשתרצו, תוכלו להוסיף יומן באותו חשבון.</p><a href={`${BIZFIND}/for-business/register?plan=listing_free`} className="m-button m-primary">פותחים כרטיס בחינם <ArrowLeft size={18}/></a><Link href="/advertise" className="m-text-link">איך זה עובד <ArrowLeft size={17}/></Link></article>
 <article className="m-route m-route-light"><span className="m-route-tag"><Search size={18}/> למי שמחפש עסק</span><h3>מה מחפשים היום?</h3><p>גלו עסקים לפי תחום ומיקום, ראו שירותים וביקורות וקבעו תור אצל עסקים שמציעים הזמנה אונליין.</p><form action={`${BIZFIND}/explore`} method="get" className="m-find-form"><label><Search size={20}/><input name="q" placeholder="מה מחפשים?" aria-label="מה מחפשים" /></label><label><MapPin size={20}/><input name="city" placeholder="עיר" aria-label="עיר"/></label><button type="submit" className="m-button m-primary">חיפוש <ArrowLeft size={18}/></button></form><a href={BIZFIND} className="m-text-link">לכל העסקים ב־BizFind <ArrowLeft size={17}/></a></article>
 </div></section>
}

const automationGroups = [
 {icon:CalendarDays,title:"לפני התור",items:["אישור תור וקביעת אונליין","תזכורות שבוע, 3 ימים, יום, בוקר ושעתיים לפני","עדכון שינוי או ביטול","בקשת מקדמה, תזכורת ואישור תשלום"]},
 {icon:Receipt,title:"אחרי הביקור",items:["הודעה לאחר תשלום","הנחיות אחרי טיפול לפי שירות","קישור לביקורות בהודעות אחרי טיפול","רישום תשלום והטבות מועדון"]},
 {icon:Gift,title:"מועדון ושימור",items:["ברוכים הבאים והצטרפות למועדון","מתנת הצטרפות ונקודות","הטבת יום הולדת וקופון","הודעות מימוש ויתרת נקודות (גם ידנית)"]},
 {icon:MessageCircle,title:"תקשורת חכמה",items:["תבניות הודעות מותאמות לעסק","WhatsApp ומייל לפי חיבור","הודעות תפוצה לפי קבוצות","ניהול הסרה מדיוור"]},
];
export function AutomationShowcase(){
 return <section className="m-auto s-wrap" aria-labelledby="m-auto-title"><div className="m-section-intro"><span className="m-overline">אוטומציות ושימור לקוחות</span><h2 id="m-auto-title">העסק ממשיך לעבוד<br/>גם כשאתם עסוקים.</h2><p>אישורי תורים, תזכורות, מקדמות, הודעות לאחר טיפול, ימי הולדת והטבות. בוחרים מה להפעיל, והמערכת דואגת לשאר בהתאם למסלול ולחיבורים.</p></div><div className="m-auto-grid">{automationGroups.map((g,i)=><article className="m-auto-card" key={g.title}><span className="m-auto-index">0{i+1}</span><div className="m-auto-icon"><g.icon size={26} aria-hidden/></div><h3>{g.title}</h3><ul>{g.items.map(s=><li key={s}><Check size={16} aria-hidden/>{s}</li>)}</ul></article>)}</div><div className="m-auto-note">שליחה ופעולות אוטומטיות בהתאם להגדרות, הרשאות, מסלול וחיבורי העסק.</div><Link href="/features" className="m-text-link">לכל יכולות המערכת <ArrowLeft size={18}/></Link></section>
}
export function VikiShowcase(){
 const video=useRef<HTMLVideoElement>(null);
 const stage=useRef<HTMLDivElement>(null);
 const [playing,setPlaying]=useState(false);
 const [visible,setVisible]=useState(false);
 useEffect(()=>{const mq=window.matchMedia("(prefers-reduced-motion: reduce)");const change=()=>setPlaying(!mq.matches);change();mq.addEventListener("change",change);const obs=new IntersectionObserver(([e])=>setVisible(e.isIntersecting),{threshold:.25});if(stage.current)obs.observe(stage.current);return()=>{mq.removeEventListener("change",change);obs.disconnect()}},[]);
 useEffect(()=>{if(playing&&visible){video.current?.play().catch(()=>setPlaying(false))}else video.current?.pause()},[playing,visible]);
 return <section className="m-viki-section" id="m-viki" aria-labelledby="m-viki-title"><div className="s-wrap m-viki-grid"><div className="m-viki-copy"><span className="m-overline"><Sparkles size={17} aria-hidden/> הכירו את ויקי</span><h2 id="m-viki-title">העוזרת האישית<br/>של העסק שלכם.</h2><p>הכירו את ויקי, העוזרת האישית והחכמה לעסק. היא עוזרת להבין את ההכנסות, לזהות מה דורש טיפול, להתמקד בפעולות החשובות ולהתקדם ליעדים שהצבתם לעצמכם.</p><div className="m-viki-list"><div><BarChart3 size={22} aria-hidden/><span><b>תובנות על העסק</b><small>סיכומים שבועיים וחודשיים, הכנסות והתקדמות ליעדים.</small></span></div><div><CalendarDays size={22} aria-hidden/><span><b>מבט קדימה</b><small>התורים והמשימות הקרובים, מתוך הפעילות הקיימת.</small></span></div><div><Sparkles size={22} aria-hidden/><span><b>המלצות מעשיות</b><small>תובנות והצעות לפעולה מתוך לוח הבקרה, בהתאם להרשאות.</small></span></div></div><Link href="/features" className="m-text-link">גלו מה עוד המערכת עושה <ArrowLeft size={18}/></Link></div><div className="m-viki-visual" ref={stage}><div className="m-viki-top"><span><i/> VIKI <span className="m-viki-top-caption">העוזרת שלכם</span></span><button type="button" className="m-viki-play" onClick={()=>setPlaying(v=>!v)} aria-label={playing?"השהיית ההנפשה של ויקי":"הפעלת ההנפשה של ויקי"}>{playing?<Pause size={18}/>:<Play size={18}/>}</button></div><video ref={video} muted loop playsInline preload="metadata" poster="/site/viki-marketing-poster.webp" src="/site/Viki-BizControl-Animation.mp4" aria-label="הנפשה של ויקי עם המחשת המלצה עסקית"/><div className="m-viki-bottom"><Sparkles size={16} aria-hidden/> המחשת אנימציה בלבד · לא נתוני עסק אמיתיים</div></div></div></section>
}

// Reveal the existing marketing content once it enters the viewport. The page stays
// readable before hydration, without JS, and when reduced motion is enabled.
export function MarketingScrollMotion(){
 useEffect(()=>{
  const prefersReduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  if(prefersReduced.matches || !("IntersectionObserver" in window))return;
  const selectors=".m-product .m-section-intro,.m-product-tabs,.m-auto .m-section-intro,.m-auto-card,.m-viki-copy,.m-viki-visual,.m-routes .m-section-intro,.m-route,.m-mobile-copy,.m-mobile-visual,.m-plans .m-section-intro,.m-home .s-cta";
  const nodes=Array.from(document.querySelectorAll<HTMLElement>(selectors));
  const observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    if(!entry.isIntersecting)continue;
    entry.target.classList.add("m-reveal-visible");observer.unobserve(entry.target);
   }
  },{threshold:0.04,rootMargin:"0px 0px -5% 0px"});
  for(const node of nodes){
   // Don't hide content already visible when the browser restores scroll position.
   if(node.getBoundingClientRect().top>=window.innerHeight){
    node.classList.add("m-reveal-ready");observer.observe(node);
   }
  }
  const clear=()=>{observer.disconnect();for(const node of nodes)node.classList.remove("m-reveal-ready","m-reveal-visible")};
  const handlePreference=()=>{if(prefersReduced.matches)clear()};
  prefersReduced.addEventListener("change",handlePreference);
  return ()=>{clear();prefersReduced.removeEventListener("change",handlePreference)};
 },[]);
 return null;
}
