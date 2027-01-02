import type { Metadata } from "next";
import { CalendarCheck, ChevronLeft, Clock, Eye, Images, ListChecks, MessageCircle, Search, Star, type LucideIcon } from "lucide-react";
import ClosingBand from "@/components/site/ClosingBand";
import { Phone } from "@/components/site/Devices";
import { BIZFIND } from "@/lib/site";

export const metadata: Metadata = {
    title: "פרסום העסק ב־BizFind",
    description: "עמוד לעסק ב־BizFind: מופיעים בחיפוש לפי תחום ועיר, עם שירותים, מחירים, תמונות וביקורות — ולקוחות מתקשרים או שולחים וואטסאפ. הזמנות אונליין זמינות לאחר הצטרפות ליומן.",
    alternates: { canonical: "/advertise" },
};

// What a business gets on BizFind today — the page, the search, the contact and the views count. The advertising-only
// plan and paid promotion are planned (the commercial plan, T03/T04) and are marked "בקרוב", never sold here yet.
const PAGE: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: Images, title: "תמונות ועבודות", text: "גלריה שמראה את מה שאתם עושים." },
    { icon: ListChecks, title: "שירותים ומחירים", text: "מה יש אצלכם, כמה זמן זה לוקח ומאיזה מחיר." },
    { icon: Star, title: "דירוג וביקורות", text: "מה לקוחות אומרים — ליד שם העסק." },
    { icon: CalendarCheck, title: "תור אונליין", text: "עם שדרוג ל־BizControl והפעלת הזמנות אונליין, מקבלים בקשות ישירות ליומן." },
    { icon: MessageCircle, title: "וואטסאפ וטלפון", text: "הלקוח פונה בלחיצה, ישר מהעמוד." },
    { icon: Eye, title: "כמה צפו בעמוד", text: "רואים במערכת כמה אנשים נכנסו לעמוד של העסק." },
];

export default function AdvertisePage() {
    return (
        <>
            <section className="s-section" style={{ paddingTop: "clamp(3rem, 2rem + 4vw, 5.5rem)" }}>
                <div className="s-wrap s-split">
                    <div className="s-split__copy s-enter">
                        <span className="s-eyebrow"><Search aria-hidden /> BizFind · לבעלי עסקים</span>
                        <h1 style={{ fontSize: "clamp(2.3rem, 1.4rem + 3.4vw, 4rem)", fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.05 }}>
                            העסק שלך, איפה שהלקוחות מחפשים.
                        </h1>
                        <p className="s-lead">
                            כל עסק יכול לפתוח כרטיס חינמי ב־BizFind. מופיעים בחיפוש לפי תחום ועיר, ולקוחות מתקשרים ושולחים וואטסאפ — ישר מהכרטיס.
                        </p>
                        <div className="s-actions">
                            <a href={`${BIZFIND}/for-business/register?plan=listing_free`} className="s-btn s-btn--primary s-btn--lg">פותחים כרטיס עסקי חינם <ChevronLeft aria-hidden /></a>
                            <a href={BIZFIND} className="s-btn s-btn--ghost s-btn--lg">לראות את BizFind</a>
                        </div>
                        <p className="s-note">חינם ללא הגבלת זמן · בלי כרטיס אשראי</p>
                    </div>
                    <figure style={{margin:0,minWidth:0}}><div className="s-phones s-stage--enter">
                        <Phone src="/site/bizfind-business-phone.webp" alt="עמוד של עסק ב־BizFind בטלפון" priority />
                        <Phone src="/site/bizfind-home-phone.webp" alt="החיפוש ב־BizFind בטלפון" />
                    </div>
                    <figcaption style={{marginTop:"1rem",textAlign:"center",fontSize:".8rem",color:"var(--s-muted)"}}>צילומים מהמערכת · כרטיס עסקי להמחשה</figcaption></figure>
                </div>
            </section>

            <section className="s-section s-section--paper" aria-labelledby="page-title">
                <div className="s-wrap">
                    <div className="s-head">
                        <h2 id="page-title" className="s-h2">מה יש בעמוד של העסק</h2>
                        <p className="s-lead">אפשר לנהל את הכרטיס באזור העסקי של BizFind ולהוסיף את מערכת הניהול של BizControl באותו חשבון בהמשך.</p>
                    </div>
                    <div className="s-grid s-grid--3">
                        {PAGE.map(p => {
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

            <section className="s-section" aria-labelledby="google-title">
                <div className="s-wrap s-split">
                    <div className="s-split__copy s-reveal">
                        <h2 id="google-title" className="s-h2">גם למי שמחפש בגוגל</h2>
                        <p className="s-lead">
                            לכל עסק, לכל תחום ולכל עיר יש ב־BizFind עמוד משלו, שבנוי כדי להופיע בחיפוש בגוגל. מי שמחפש ״קעקועים בתל
                            אביב״ יכול להגיע ישר לעסקים בעיר — ומשם לעמוד שלכם.
                        </p>
                    </div>
                    <div className="s-card s-reveal">
                        <div className="s-card__top">
                            <h3 className="s-h3">בדרך ל־BizFind</h3>
                            <span className="s-soon"><Clock aria-hidden /> בקרוב</span>
                        </div>
                        <ul className="s-checks">
                            <li><ChevronLeft aria-hidden /> קידום בתוצאות החיפוש — תמיד עם התווית ״ממומן״, בלי לשנות את הדירוג והביקורות</li>
                        </ul>
                        <p className="s-note">הכרטיס העסקי נשאר חינמי; קידום ממומן יהיה תוספת נפרדת.</p>
                    </div>
                </div>
            </section>

            <ClosingBand title="רוצים שימצאו אתכם?" text="הכרטיס העסקי חינם. אפשר להוסיף יומן וניהול עסק בהמשך." href={`${BIZFIND}/for-business/register?plan=listing_free`} buttonText="פתיחת כרטיס עסקי חינם" />
        </>
    );
}
