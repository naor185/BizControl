import type { Metadata } from "next";
import Link from "next/link";
import {
    BarChart3, BellRing, CalendarDays, CalendarSync, ChevronLeft, Contact, CreditCard, Dumbbell, Gift, Globe, Inbox, Languages,
    Megaphone, Receipt, Sparkles, Users, type LucideIcon,
} from "lucide-react";
import Faq, { OWNER_QUESTIONS } from "@/components/site/Faq";
import ClosingBand from "@/components/site/ClosingBand";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import { Laptop, Phone } from "@/components/site/Devices";
import { JOIN_URL, getBusinessTypes } from "@/lib/site";

export const metadata: Metadata = {
    title: "מערכת BizControl — כל מה שיש בה",
    description: "יומן ותורים, לקוחות, קופה ותשלומים, תזכורות בוואטסאפ, מועדון לקוחות, לידים, צוות, שיעורים ומנויים — מערכת אחת לעסקי שירות.",
    alternates: { canonical: "/features" },
};

// only what the system does today (the owner: "only existing capabilities; a future one is marked")
const PARTS: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: CalendarDays, title: "יומן ותורים", text: "לפי עובד, שירות ומשך; יום, שבוע וחודש; גוררים כדי להזיז; מקדמה מסומנת על התור." },
    { icon: Contact, title: "לקוחות", text: "כרטיס לכל לקוח: היסטוריה, תשלומים, תמונות, הערות והצהרת בריאות חתומה." },
    { icon: CreditCard, title: "קופה ותשלומים", text: "כרטיס אשראי וביט בעמוד התשלום של העסק, תשלומים לפי מה שהעסק קובע, קבלות וקישור תשלום." },
    { icon: BellRing, title: "הודעות ותזכורות", text: "אישור תור ותזכורות — שבוע, 3 ימים ויום לפני, בבוקר התור ושעתיים לפני. בוואטסאפ ובמייל." },
    { icon: Gift, title: "מועדון לקוחות", text: "נקודות, קופונים, הטבת יום הולדת וכרטיסי מתנה — מחובר לקופה." },
    { icon: Inbox, title: "לידים", text: "פניות מכל מקור במקום אחד, עם תיוג אוטומטי." },
    { icon: BarChart3, title: "דוחות ונתונים", text: "הכנסות, תורים, לקוחות חוזרים וביצועי עובדים." },
    { icon: Sparkles, title: "ויקי", text: "המלצות בלוח הבקרה לפי מה שקורה בעסק היום." },
    { icon: Users, title: "צוות והרשאות", text: "משמרות, שעון נוכחות, משימות, יעדים ושכר — והרשאות לכל עובד." },
    { icon: Dumbbell, title: "שיעורים ומנויים", text: "מערכת שעות, כרטיסיות, מנויים, רשימת המתנה וביטול מאוחר." },
    { icon: Megaphone, title: "הודעות תפוצה", text: "הודעה ללקוחות לפי קבוצה, עם הסרה מדיוור." },
    { icon: Receipt, title: "הוצאות", text: "מצלמים חשבונית של ספק, והמערכת ממלאת את הפרטים." },
    { icon: Globe, title: "עמוד ב־BizFind", text: "העסק בחיפוש, תור אונליין, וכמה אנשים צפו בעמוד." },
    { icon: CalendarSync, title: "יומן Google", text: "התורים מופיעים גם ביומן Google שלך." },
    { icon: Languages, title: "עברית ואנגלית", text: "המערכת, וגם ההודעות ללקוחות, בשתי השפות." },
];

export default async function FeaturesPage() {
    const types = (await getBusinessTypes()).filter(t => !t.directory_only);
    return (
        <>
            <section className="s-pagehead s-wrap s-enter">
                <span className="s-eyebrow">BizControl</span>
                <h1>כל העסק במקום אחד.</h1>
                <p className="s-lead">
                    יומן, לקוחות, קופה, תזכורות, מועדון וצוות — לסטודיו, למספרה, לקליניקה ולחדר הכושר. בעברית ובאנגלית, במחשב ובאפליקציה.
                </p>
                <div className="s-actions" style={{ justifyContent: "center" }}>
                    <a href={JOIN_URL} className="s-btn s-btn--primary s-btn--lg">מתחילים חודש חינם <ChevronLeft aria-hidden /></a>
                    <Link href="/pricing" className="s-btn s-btn--ghost s-btn--lg">מחירים</Link>
                </div>
                <p className="s-note">בלי כרטיס אשראי · בלי התחייבות</p>
            </section>

            <section className="s-wrap" style={{ paddingBottom: "clamp(3.5rem, 2rem + 5vw, 7rem)" }}>
                <div className="s-duo s-stage--enter" style={{ maxWidth: 1000, marginInline: "auto" }}>
                    <Laptop src="/site/dashboard-desktop.webp" alt="לוח הבקרה של BizControl במחשב" priority />
                    <Phone src="/site/calendar-phone.webp" alt="יומן התורים של BizControl בטלפון" />
                </div>
                    <p style={{textAlign:"center",fontSize:".8rem",color:"var(--s-muted)"}}>צילומי מסך מהמערכת · נתוני המחשה בלבד</p>
            </section>

            <section className="s-section s-section--paper" aria-labelledby="parts-title">
                <div className="s-wrap">
                    <div className="s-head">
                        <h2 id="parts-title" className="s-h2">מה יש במערכת</h2>
                        <p className="s-lead">כל מה שכאן קיים במערכת היום. חלק מהיכולות תלויות במסלול — <Link className="s-link" href="/pricing">מה כלול בכל מסלול</Link>.</p>
                    </div>
                    <div className="s-grid s-grid--3">
                        {PARTS.map(p => {
                            const Icon = p.icon;
                            return (
                                <div key={p.title} className="s-reason s-reveal">
                                    <span className="s-reason__icon"><Icon aria-hidden /></span>
                                    <h3 className="s-h3">{p.title}</h3>
                                    <p>{p.text}</p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section className="s-section" aria-labelledby="fit-title">
                <div className="s-wrap s-split">
                    <div className="s-split__copy s-reveal">
                        <h2 id="fit-title" className="s-h2">מדברת בשפה של התחום שלך</h2>
                        <p className="s-lead">
                            מקעקע, ספרית, מטפלת, מאמן — המערכת קוראת לכל דבר בשם שלו אצלכם. השירותים, ההודעות ללקוחות והמסכים מותאמים
                            לתחום שבחרתם בהרשמה.
                        </p>
                        {types.length > 0 && (
                            <div className="s-chips">
                                {types.map(t => <span key={t.key} className="s-chip"><BusinessTypeIcon name={t.icon} size={15} /> {t.label}</span>)}
                            </div>
                        )}
                    </div>
                    <div className="s-reveal">
                        <Laptop src="/site/pos-desktop.webp" alt="הקופה של BizControl עם מוצרים בעגלה" />
                         <p style={{textAlign:"center",fontSize:".8rem",color:"var(--s-muted)"}}>צילום מהמערכת · נתוני המחשה בלבד</p>
                    </div>
                </div>
            </section>

            <section className="s-section s-section--paper" aria-label="שאלות נפוצות">
                <div className="s-wrap"><Faq items={OWNER_QUESTIONS} /></div>
            </section>

            <ClosingBand />
        </>
    );
}
