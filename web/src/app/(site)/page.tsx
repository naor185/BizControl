import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, Check, ChevronLeft, Languages, Search, ShieldCheck, Smartphone, Store, Users, Wallet } from "lucide-react";
import HeroModes from "@/components/site/HeroModes";
import ProductTour from "@/components/site/ProductTour";
import PlanCards from "@/components/site/PlanCards";
import Faq, { OWNER_QUESTIONS } from "@/components/site/Faq";
import ClosingBand from "@/components/site/ClosingBand";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import { Laptop, Phone } from "@/components/site/Devices";
import { APP_STORE_URL, BIZFIND, JOIN_URL, SITE_URL, SUPPORT_EMAIL, getBusinessTypes, getPlans } from "@/lib/site";

// www.biz-control.com — the visitor's home page (signed in, or in the app → the calendar; SiteGate). Three ways in:
// find a business (BizFind), advertise one (a BizFind page), manage one (BizControl). Pictures are real screens with
// made-up data; plans and business types are the live lists. No numbers about the platform — none are made up.
export const metadata: Metadata = {
    title: { absolute: "BizControl — מוצאים עסק. מפרסמים עסק. מנהלים עסק." },
    alternates: { canonical: "/" },
};

const REASONS = [
    { icon: BellRing, title: "פחות תורים שנשכחים", text: "תזכורות בוואטסאפ יוצאות לבד, בזמנים שבוחרים." },
    { icon: Wallet, title: "מקדמה לפני שהלקוח מגיע", text: "קישור תשלום בוואטסאפ — והתשלום מסומן על התור." },
    { icon: Users, title: "צוות בלי בלגן", text: "משמרות, שעון נוכחות, משימות והרשאות לכל עובד." },
    { icon: Search, title: "לקוחות חדשים מ־BizFind", text: "העמוד של העסק מופיע בחיפוש, עם תור אונליין." },
    { icon: ShieldCheck, title: "המידע שלך מוגן", text: "כל עסק מופרד לגמרי מהאחרים, והרשאות לפי תפקיד." },
    { icon: Languages, title: "עברית ואנגלית", text: "המערכת, וגם ההודעות ללקוחות, בשתי השפות." },
];

export default async function HomePage() {
    const [plans, types] = await Promise.all([getPlans(), getBusinessTypes()]);
    const fields = types.filter(t => !t.directory_only).slice(0, 8);
    const org = {
        "@context": "https://schema.org", "@type": "Organization", name: "BizControl", url: SITE_URL,
        logo: `${SITE_URL}/logo.png`, email: SUPPORT_EMAIL, sameAs: [APP_STORE_URL],
    };

    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(org) }} />

            {/* ── hero ── */}
            <section className="s-hero">
                <div className="s-wrap s-hero__grid">
                    <div className="s-hero__copy s-enter">
                        <HeroModes bizfind={BIZFIND} joinUrl={JOIN_URL} types={types.slice(0, 4)} />
                        <div className="s-trust">
                            <span><Check aria-hidden /> חודש ראשון חינם</span>
                            <span><Check aria-hidden /> בלי כרטיס אשראי</span>
                            <span><Check aria-hidden /> בעברית, במחשב ובאייפון</span>
                        </div>
                    </div>
                    <div className="s-stage s-stage--enter">
                        <Laptop src="/site/calendar-desktop.webp" alt="יומן התורים של BizControl בתצוגת שבוע" priority />
                        <Phone src="/site/bizfind-business-phone.webp" alt="עמוד של עסק ב־BizFind בטלפון, עם קביעת תור ווואטסאפ" priority />
                    </div>
                </div>
            </section>

            {/* ── BizFind: for the people looking ── */}
            <section className="s-section s-section--paper" aria-labelledby="bizfind-title">
                <div className="s-wrap" style={{ display: "grid", gap: "clamp(3rem, 2rem + 4vw, 5.5rem)" }}>
                    <div className="s-split">
                        <div className="s-split__copy s-reveal">
                            <span className="s-eyebrow"><Search aria-hidden /> BizFind · למי שמחפש</span>
                            <h2 id="bizfind-title" className="s-h2">מוצאים עסק טוב, קרוב, ופנוי</h2>
                            <p className="s-lead">
                                מחפשים לפי תחום, עיר או שם, ונכנסים לעמוד של העסק: שירותים, מחירים, תמונות וביקורות. אצל עסק שמקבל
                                הזמנות אונליין — קובעים תור ישר מהעמוד.
                            </p>
                            <ul className="s-checks">
                                <li><Check aria-hidden /> בלי הרשמה כדי לחפש ולצפות</li>
                                <li><Check aria-hidden /> מתקשרים או שולחים וואטסאפ ישר מהעמוד</li>
                                <li><Check aria-hidden /> דירוג וביקורות של לקוחות</li>
                            </ul>
                            <div className="s-actions">
                                <a href={BIZFIND} className="s-btn s-btn--primary">לחיפוש ב־BizFind <ChevronLeft aria-hidden /></a>
                            </div>
                        </div>
                        <div className="s-phones s-reveal">
                            <Phone src="/site/bizfind-home-phone.webp" alt="דף הבית של BizFind בטלפון, עם חיפוש לפי עיר ותחום" />
                            <Phone src="/site/bizfind-business-phone.webp" alt="עמוד של עסק ב־BizFind בטלפון" />
                        </div>
                    </div>
                    {fields.length > 0 && (
                        <div>
                            <h3 className="s-h3" style={{ marginBottom: "1.25rem" }}>תחומים ב־BizFind</h3>
                            <div className="s-grid s-grid--4">
                                {fields.map(t => (
                                    <a key={t.key} href={`${BIZFIND}/c/${encodeURIComponent(t.key)}`} className="s-field s-reveal">
                                        <span className="s-field__icon"><BusinessTypeIcon name={t.icon} size={22} /></span>
                                        {t.label}
                                        <ChevronLeft className="s-field__go" aria-hidden />
                                    </a>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* ── BizControl: the business itself (the deep band) ── */}
            <section className="s-section s-deep" aria-labelledby="tour-title">
                <div className="s-wrap">
                    <div className="s-head s-head--center">
                        <span className="s-eyebrow"><Store aria-hidden /> BizControl · לבעל העסק</span>
                        <h2 id="tour-title" className="s-h2">כל העסק במקום אחד — מהתור הראשון ועד הלקוח שחוזר</h2>
                        <p className="s-lead">יומן, תזכורות, קופה, לקוחות ומועדון, צוות — מערכת אחת, בעברית, במחשב ובטלפון.</p>
                    </div>
                    <ProductTour />
                </div>
            </section>

            {/* ── why ── */}
            <section className="s-section" aria-labelledby="why-title">
                <div className="s-wrap">
                    <div className="s-head">
                        <h2 id="why-title" className="s-h2">למה לנהל את העסק ב־BizControl</h2>
                    </div>
                    <div className="s-grid s-grid--3">
                        {REASONS.map(r => {
                            const Icon = r.icon;
                            return (
                                <div key={r.title} className="s-reason s-reveal">
                                    <span className="s-reason__icon"><Icon aria-hidden /></span>
                                    <h3 className="s-h3">{r.title}</h3>
                                    <p>{r.text}</p>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* ── plans ── */}
            <section className="s-section s-section--paper" aria-labelledby="plans-title">
                <div className="s-wrap">
                    <div className="s-head s-head--center">
                        <h2 id="plans-title" className="s-h2">מתחילים בחינם. ממשיכים במסלול שמתאים.</h2>
                        <p className="s-lead">המחירים לחודש, לפני מע״מ. בלי התחייבות — מבטלים מתי שרוצים.</p>
                    </div>
                    <PlanCards plans={plans} joinUrl={JOIN_URL} />
                    <p style={{ textAlign: "center", marginTop: "2rem" }}>
                        <Link href="/pricing" className="s-link">מה כלול בכל מסלול <ChevronLeft aria-hidden /></Link>
                    </p>
                </div>
            </section>

            {/* ── the app ── */}
            <section className="s-section" aria-labelledby="app-title">
                <div className="s-wrap s-apps">
                    <div className="s-split__copy s-reveal">
                        <span className="s-eyebrow"><Smartphone aria-hidden /> האפליקציה</span>
                        <h2 id="app-title" className="s-h2">העסק בכיס</h2>
                        <p className="s-lead">
                            BizControl לאייפון — לבעל העסק ולצוות: היומן, הקופה וההתראות על כל תור חדש. במחשב ובאנדרואיד — מהדפדפן,
                            באותו חשבון.
                        </p>
                        <div className="s-actions">
                            <a className="s-store" href={APP_STORE_URL}>
                                <Smartphone aria-hidden />
                                <span><small>להורדה ב־</small><b>App Store</b></span>
                            </a>
                            <Link href="/download" className="s-link">כל הדרכים להשתמש <ChevronLeft aria-hidden /></Link>
                        </div>
                    </div>
                    <div className="s-phones s-reveal">
                        <Phone src="/site/calendar-phone.webp" alt="יומן התורים באפליקציה של BizControl" />
                        <Phone src="/site/dashboard-phone.webp" alt="לוח הבקרה באפליקציה של BizControl" />
                    </div>
                </div>
            </section>

            {/* ── questions ── */}
            <section className="s-section s-section--paper" aria-label="שאלות נפוצות">
                <div className="s-wrap"><Faq items={OWNER_QUESTIONS} /></div>
            </section>

            <ClosingBand />
        </>
    );
}
