"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, CalendarDays, Check, ChevronLeft, CircleDollarSign, Clock3, CreditCard, Gift, LayoutDashboard, MapPin, MessageCircle, Pause, Play, Search, Sparkles, Store, Users, Wallet } from "lucide-react";
import { BIZFIND, JOIN_URL } from "@/lib/site";

const steps = [
 {icon:CalendarDays,label:"קביעת תור",title:"תור חדש",sub:"קביעת תורים אונליין",detail:"התור מופיע ביומן של נותן השירות.",color:"sky"},
 {icon:MessageCircle,label:"תזכורת",title:"מזכירים בזמן",sub:"הודעות אוטומטיות",detail:"תזכורות לפי ההגדרות של העסק.",color:"aqua"},
 {icon:Wallet,label:"תשלום",title:"התשלום נרשם",sub:"קופה ומקדמות",detail:"רושמים תשלום ומנהלים את המכירה.",color:"indigo"},
 {icon:Gift,label:"מועדון לקוחות",title:"הלקוח חוזר",sub:"נקודות והטבות",detail:"היסטוריית פעילות ומועדון מחוברים.",color:"gold"},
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
    <span className="m-kicker"><i/> מערכת לניהול עסקי שירות</span>
    <h1 id="m-title">אתם מנהלים את העסק.<br/><em>אנחנו מחברים את הכל.</em></h1>
    <p>מהתור הראשון ועד התשלום והלקוח שחוזר. יומן חכם, קופה, צוות, מועדון לקוחות ופרסום ב־BizFind. הכל במערכת אחת.</p>
    <div className="m-actions">
     <a href={JOIN_URL} className="m-button m-primary">מתחילים 30 יום בחינם <ArrowLeft size={19} aria-hidden/></a>
     <a href="#m-product" className="m-button m-outline">הכירו את המערכת <ArrowDown size={18} aria-hidden/></a>
    </div>
    <div className="m-promise"><span><Check size={15}/> בלי כרטיס אשראי</span><span><Check size={15}/> במחשב ובטלפון</span><span><Check size={15}/> בעברית</span></div>
   </div>
   <div className="m-motion" data-playing={playing && visible} ref={ref} aria-label="המחשה אינטראקטיבית של מסלול לקוח בעסק">
    <div className="m-motion-top"><div className="m-motion-brand"><span className="m-status"/><span>העסק שלכם, מחובר</span></div><button className="m-pause" onClick={()=>setPlaying(p=>!p)} aria-label={playing?"השהיית אנימציה":"הפעלת אנימציה"}>{playing?<Pause size={15}/>:<Play size={15}/>}</button></div>
    <div className="m-stage">
      <div className="m-orbit m-orbit-a"/><div className="m-orbit m-orbit-b"/><div className="m-orbit m-orbit-c"/>
      <svg className="m-lines" viewBox="0 0 600 350" fill="none" aria-hidden><path d="M300 175 Q365 75 475 63 M300 175 Q220 75 130 63 M300 175 Q395 270 475 277 M300 175 Q200 270 130 277" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 5"/><circle cx="300" cy="175" r="79" stroke="currentColor" strokeOpacity=".4"/></svg>
      <div className="m-hub" aria-hidden><div className="m-hub-ripple"/><div className="m-hub-face"><img src="/logo.png" alt=""/><b>BizControl</b><small>מרכז השליטה</small></div></div>
      {steps.map((s,i)=>{const I=s.icon;return <button key={s.label} type="button" className={`m-node m-node-${i} ${active===i?"is-active":""}`} aria-pressed={active===i} onClick={()=>{setActive(i);setPlaying(false)}}><span className="m-node-icon"><I size={22} aria-hidden/></span><span><b>{s.label}</b><small>{s.sub}</small></span></button>})}
    </div>
    <div className="m-event" key={step.label}><span className="m-event-icon"><Icon size={23}/></span><div><b>{step.title}</b><small>{step.detail}</small></div><span className="m-event-check"><Check size={18}/></span></div>
    <div className="m-motion-bottom"><span>המחשת תהליך, לא נתוני לקוחות</span><div className="m-dots">{steps.map((s,i)=><button key={s.label} aria-label={s.label} aria-pressed={active===i} onClick={()=>{setActive(i);setPlaying(false)}}/>)}</div></div>
   </div>
  </div>
  <div className="m-rail s-wrap"><span><CalendarDays/> יומן ותורים</span><span><CreditCard/> קופה ותשלומים</span><span><Users/> ניהול צוות</span><span><Gift/> מועדון לקוחות</span><span><LayoutDashboard/> תובנות עסקיות</span></div>
 </section>
}

const products=[
 {icon:CalendarDays, title:"יום עבודה מסודר.", name:"יומן וקביעת תורים", text:"ראו מי מגיע, מי פנוי ומה צריך לקרות היום. לקוחות יכולים לקבוע תור אונליין לפי זמינות ושירות.", bullets:["יומן לפי איש צוות ושירות","הפסקות, משימות ותורים חוזרים","תזכורות ואישורי תור לפי הגדרה"], rows:[["יומן","יום / שבוע / חודש"],["זמינות הצוות","ניהול שעות עבודה"],["קביעת אונליין","לפי שירות ונותן שירות"]]},
 {icon:CreditCard,title:"מכירה בלי בלגן.",name:"קופה ופיננסים",text:"עקבו אחרי העסקאות, מקדמות, תשלומים והוצאות במקום אחד. ניהול הכנסות מול הוצאות בלי לעבור בין מערכות.",bullets:["שירותים ומוצרים בקופה","תשלומים, מקדמות וקבלות","מעקב הכנסות והוצאות"],rows:[["קופה","שירותים ומוצרים"],["מקדמות","שיוך לתור"],["פיננסים","הכנסות והוצאות"]]},
 {icon:Users,title:"כל לקוח במקום אחד.",name:"לקוחות ומועדון",text:"היסטוריית לקוח, תמונות, הערות ותשלומים. בנו מערכת יחסים מתמשכת בעזרת נקודות, הטבות וכרטיסי מתנה.",bullets:["כרטיס לקוח והיסטוריה","מועדון נקודות וקופונים","כרטיסי מתנה"],rows:[["כרטיס לקוח","היסטוריית ביקורים"],["מועדון","נקודות והטבות"],["Gift Card","כרטיסי מתנה"]]},
 {icon:Sparkles,title:"תמונה ברורה של העסק.",name:"לוח בקרה וויקי",text:"קבלו מבט על ההכנסות, התורים והדברים שדורשים טיפול. ויקי עוזרת לזהות את המשימות החשובות.",bullets:["לוח הכנסות ותפוסה","מעקב בקשות ותשלומים","המלצות לפעולות"],rows:[["לוח בקרה","מבט על העסק"],["ממתין לטיפול","תורים ותשלומים"],["ויקי","המלצות עסקיות"]]},
] as const;

export function ProductExplorer(){
 const [selected,setSelected]=useState(0);const p=products[selected];const Icon=p.icon;
 return <section id="m-product" className="m-product s-wrap" aria-labelledby="m-product-title">
   <div className="m-section-intro"><span className="m-overline">מערכת אחת. כל הכלים.</span><h2 id="m-product-title">העסק עובד טוב יותר<br/>כשהכל מחובר.</h2><p>לא צריך לעבור בין יומן, הודעות, קופה וקבצים. בחרו מה הכי חשוב לכם וגלו איך זה עובד.</p></div>
   <div className="m-product-tabs" role="tablist" aria-label="יכולות המערכת" onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault(); const next=(selected+(e.key==="ArrowLeft"?1:-1)+products.length)%products.length;setSelected(next);(e.currentTarget.children[next] as HTMLElement).focus()}}}>{products.map((v,i)=><button key={v.name} id={`m-product-tab-${i}`} role="tab" aria-controls="m-product-panel" aria-selected={i===selected} tabIndex={i===selected?0:-1} onClick={()=>setSelected(i)}><v.icon size={20}/>{v.name}</button>)}</div>
   <div className="m-product-panel" id="m-product-panel" role="tabpanel" aria-labelledby={`m-product-tab-${selected}`} key={p.name}><div className="m-product-info"><span className="m-overline">{p.name}</span><h3>{p.title}</h3><p>{p.text}</p><ul>{p.bullets.map(b=><li key={b}><Check size={18}/>{b}</li>)}</ul><Link href="/features" className="m-text-link">לכל היכולות <ArrowLeft size={18}/></Link></div><div className="m-product-demo" aria-label="איור יכולות המערכת"><div className="m-demo-top"><span><Icon size={20}/>{p.name}</span><span className="m-mini-dot"/></div>{p.rows.map(([a,b],i)=><div className="m-demo-row" key={a} style={{animationDelay:`${i*90}ms`}}><div className="m-demo-index">0{i+1}</div><div><b>{a}</b><small>{b}</small></div><ChevronLeft size={20}/></div>)}<div className="m-demo-footer"><Check size={15}/> יכולות קיימות במערכת · המחשה בלבד</div></div></div>
 </section>
}
export function TwoRoutes(){
 return <section className="m-routes s-wrap" aria-label="BizFind"><div className="m-section-intro"><span className="m-overline">BizFind</span><h2>מגיעים ללקוחות.<br/>לקוחות מגיעים אליכם.</h2><p>בלי לבלבל בין ניהול העסק לבין פרסום. בחרו את המסלול שמתאים לכם.</p></div><div className="m-route-grid">
 <article className="m-route m-route-blue"><span className="m-route-tag"><Store size={18}/> לבעלי עסקים</span><h3>העסק שלכם.<br/>העולם יכול למצוא אותו.</h3><p>פתחו כרטיס עסקי בחינם עם שירותים, תמונות, שעות פעילות וביקורות. כשתרצו, תוכלו להוסיף יומן באותו חשבון.</p><a href={`${BIZFIND}/for-business/register?plan=listing_free`} className="m-button m-primary">פותחים כרטיס בחינם <ArrowLeft size={18}/></a><Link href="/advertise" className="m-text-link">איך זה עובד <ArrowLeft size={17}/></Link></article>
 <article className="m-route m-route-light"><span className="m-route-tag"><Search size={18}/> למי שמחפש עסק</span><h3>מה מחפשים היום?</h3><p>גלו עסקים לפי תחום ומיקום, ראו שירותים וביקורות וקבעו תור אצל עסקים שמציעים הזמנה אונליין.</p><form action={`${BIZFIND}/explore`} method="get" className="m-find-form"><label><Search size={20}/><input name="q" placeholder="מה מחפשים?" aria-label="מה מחפשים" /></label><label><MapPin size={20}/><input name="city" placeholder="עיר" aria-label="עיר"/></label><button type="submit" className="m-button m-primary">חיפוש <ArrowLeft size={18}/></button></form><a href={BIZFIND} className="m-text-link">לכל העסקים ב־BizFind <ArrowLeft size={17}/></a></article>
 </div></section>
}
