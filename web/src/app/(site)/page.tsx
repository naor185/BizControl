import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Smartphone } from "lucide-react";
import MotionHero, { AutomationShowcase, MarketingScrollMotion, ProductExplorer, TwoRoutes, VikiShowcase } from "@/components/site/MotionHero";
import PlanCards from "@/components/site/PlanCards";
import Faq, { OWNER_QUESTIONS } from "@/components/site/Faq";
import ClosingBand from "@/components/site/ClosingBand";
import { APP_STORE_URL, JOIN_URL, SITE_URL, SUPPORT_EMAIL, getPlans } from "@/lib/site";
import "./motion.css";
import "./orbit.css";

export const metadata: Metadata = {
 title:{absolute:"BizControl — מערכת לניהול עסקי שירות"},
 description:"יומן, קופה, לקוחות, צוות ומועדון במערכת אחת. התחילו חודש חינם או פתחו כרטיס עסקי בחינם ב־BizFind.",
 alternates:{canonical:"/"}
};
export default async function HomePage(){
 const plans=await getPlans();
 const org={"@context":"https://schema.org","@type":"Organization",name:"BizControl",url:SITE_URL,logo:`${SITE_URL}/logo.png`,email:SUPPORT_EMAIL,sameAs:[APP_STORE_URL]};
 return <div className="m-home">
 <script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(org)}}/>
 <MarketingScrollMotion/>
 <MotionHero/>
 <ProductExplorer/>
 <AutomationShowcase/>
 <VikiShowcase/>
 <TwoRoutes/>
 <section className="m-mobile-section"><div className="s-wrap m-mobile-grid"><div className="m-mobile-copy"><span className="m-overline">בכל מקום שאתם נמצאים</span><h2>העסק לא נשאר<br/>במשרד.</h2><p>יומן, קופה וניהול העסק גם בנייד. באייפון דרך האפליקציה, ובמחשב ובאנדרואיד דרך הדפדפן.</p><a className="m-button m-primary" href={APP_STORE_URL}><Smartphone size={20}/> להורדה ב־App Store <ArrowLeft size={18}/></a><Link href="/download" className="m-text-link">כל הדרכים להשתמש <ArrowLeft size={18}/></Link></div><div className="m-mobile-visual" aria-label="המחשת גישה לעסק בנייד"><div className="m-phone"><div className="m-phone-notch"/><img src="/logo.png" alt="BizControl"/><b>העסק שלי</b><div className="m-phone-card"><span>יומן</span><Check/></div><div className="m-phone-card"><span>קופה</span><Check/></div><div className="m-phone-card"><span>לקוחות</span><Check/></div><small>כלים לניהול העסק</small></div><div className="m-phone-float"><Smartphone size={22}/><span>במחשב ובנייד<br/><b>אותו חשבון</b></span></div></div></div></section>
 <section className="m-plans s-section s-section--paper" aria-labelledby="plans-title"><div className="s-wrap"><div className="m-section-intro"><span className="m-overline">מחירים</span><h2 id="plans-title">מתחילים בחינם.<br/>בוחרים מה מתאים לעסק.</h2><p>חודש ניסיון בלי כרטיס אשראי. המחירים לחודש לפני מע״מ.</p></div><PlanCards plans={plans} joinUrl={JOIN_URL}/><div className="m-plan-link"><Link href="/pricing" className="m-text-link">השוו בין כל המסלולים <ArrowLeft size={18}/></Link></div></div></section>
 <section className="s-section s-section--tight" aria-label="שאלות נפוצות"><div className="s-wrap"><Faq items={OWNER_QUESTIONS}/></div></section>
 <ClosingBand title="פחות זמן על ניהול. יותר זמן להקדיש לעסק." text="התחילו היום וגלו איך מרגיש כשהכול עובד ביחד." buttonText="מתחילים 30 יום בחינם"/>
 </div>
}
