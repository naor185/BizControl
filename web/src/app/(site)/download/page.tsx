import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, Clock, Laptop as LaptopIcon, Search, Smartphone, TabletSmartphone } from "lucide-react";
import ClosingBand from "@/components/site/ClosingBand";
import { Phone } from "@/components/site/Devices";
import { APP_STORE_URL, BIZFIND, LOGIN_URL, getBizFindApp } from "@/lib/site";

export const metadata: Metadata = {
    title: "האפליקציה",
    description: "BizControl לאייפון — לבעל העסק ולצוות. במחשב ובאנדרואיד מהדפדפן, באותו חשבון.",
    alternates: { canonical: "/download" },
};

// Where each app is today: BizControl in the App Store (live), the browser everywhere; Android and BizFind's own app
// are not in a store yet — marked as such. BizFind's store links come from the superadmin (GET /api/public/bizfind-app).
export default async function DownloadPage() {
    const bf = await getBizFindApp();
    return (
        <>
            <section className="s-section" style={{ paddingTop: "clamp(3rem, 2rem + 4vw, 5.5rem)" }}>
                <div className="s-wrap s-apps">
                    <div className="s-split__copy s-enter">
                        <span className="s-eyebrow"><Smartphone aria-hidden /> האפליקציה</span>
                        <h1 style={{ fontSize: "clamp(2.3rem, 1.4rem + 3.4vw, 4rem)", fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.05 }}>
                            העסק איתך, בכל מקום.
                        </h1>
                        <p className="s-lead">אותו חשבון במחשב, בטלפון ובאייפד — מה שמשנים במקום אחד מופיע בכולם.</p>
                        <div className="s-actions">
                            <a className="s-store" href={APP_STORE_URL}>
                                <Smartphone aria-hidden />
                                <span><small>להורדה ב־</small><b>App Store</b></span>
                            </a>
                        </div>
                    </div>
                    <figure style={{margin:0,minWidth:0}}><div className="s-phones s-stage--enter">
                        <Phone src="/site/dashboard-phone.webp" alt="לוח הבקרה באפליקציה של BizControl" priority />
                        <Phone src="/site/calendar-phone.webp" alt="יומן התורים באפליקציה של BizControl" />
                    </div>
                    <figcaption style={{marginTop:"1rem",textAlign:"center",fontSize:".8rem",color:"var(--s-muted)"}}>צילומי מסך מהמערכת · נתוני המחשה בלבד</figcaption></figure>
                </div>
            </section>

            <section className="s-section s-section--paper" aria-labelledby="where-title">
                <div className="s-wrap">
                    <div className="s-head">
                        <h2 id="where-title" className="s-h2">איפה עובדים עם BizControl</h2>
                    </div>
                    <div className="s-cards">
                        <article className="s-card">
                            <div className="s-card__top">
                                <span className="s-reason__icon"><Smartphone aria-hidden /></span>
                            </div>
                            <h3 className="s-h3">אייפון ואייפד</h3>
                            <p style={{ color: "var(--foreground-muted)" }}>האפליקציה של BizControl, לבעל העסק ולצוות — עם התראה על כל תור חדש.</p>
                            <a className="s-link" href={APP_STORE_URL}>להורדה ב־App Store <ChevronLeft aria-hidden /></a>
                        </article>
                        <article className="s-card">
                            <div className="s-card__top">
                                <span className="s-reason__icon"><LaptopIcon aria-hidden /></span>
                            </div>
                            <h3 className="s-h3">מחשב</h3>
                            <p style={{ color: "var(--foreground-muted)" }}>נכנסים מכל דפדפן, בלי להתקין כלום.</p>
                            <Link className="s-link" href={LOGIN_URL}>התחברות <ChevronLeft aria-hidden /></Link>
                        </article>
                        <article className="s-card">
                            <div className="s-card__top">
                                <span className="s-reason__icon"><TabletSmartphone aria-hidden /></span>
                                <span className="s-soon"><Clock aria-hidden /> אפליקציה בקרוב</span>
                            </div>
                            <h3 className="s-h3">אנדרואיד</h3>
                            <p style={{ color: "var(--foreground-muted)" }}>בינתיים — מהדפדפן בטלפון, באותו חשבון.</p>
                            <Link className="s-link" href={LOGIN_URL}>התחברות <ChevronLeft aria-hidden /></Link>
                        </article>
                        <article className="s-card">
                            <div className="s-card__top">
                                <span className="s-reason__icon"><Search aria-hidden /></span>
                                {!bf.ios && !bf.android && <span className="s-soon"><Clock aria-hidden /> בחנויות בקרוב</span>}
                            </div>
                            <h3 className="s-h3">BizFind — ללקוחות</h3>
                            <p style={{ color: "var(--foreground-muted)" }}>חיפוש עסקים וקביעת תור, ו״התורים שלי״ במקום אחד.</p>
                            <div className="s-actions">
                                {bf.ios && <a className="s-link" href={bf.ios}>App Store <ChevronLeft aria-hidden /></a>}
                                {bf.android && <a className="s-link" href={bf.android}>Google Play <ChevronLeft aria-hidden /></a>}
                                {!bf.ios && !bf.android && <a className="s-link" href={BIZFIND}>בינתיים — באתר <ChevronLeft aria-hidden /></a>}
                            </div>
                        </article>
                    </div>
                </div>
            </section>

            <ClosingBand />
        </>
    );
}
