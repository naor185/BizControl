import Link from "next/link";
import { APP_STORE_URL, BIZFIND, JOIN_URL, LEGAL, LOGIN_URL, SUPPORT_EMAIL } from "@/lib/site";

// The site's bottom: every page, and every policy page that exists (terms, privacy, billing and cancellations — on
// BizFind, one set for both — and the accessibility statement). Nothing here links to a page that doesn't exist.
const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
    { title: "מחפשים עסק", links: [
        { label: "חיפוש ב־BizFind", href: BIZFIND, external: true },
        { label: "כל העסקים", href: `${BIZFIND}/explore`, external: true },
        { label: "התורים שלי", href: `${BIZFIND}/me`, external: true },
    ] },
    { title: "בעלי עסקים", links: [
        { label: "מערכת BizControl", href: "/features" },
        { label: "פרסום ב־BizFind", href: "/advertise" },
        { label: "מחירים", href: "/pricing" },
        { label: "חודש ראשון חינם", href: JOIN_URL, external: true },
        { label: "התחברות", href: LOGIN_URL },
    ] },
    { title: "החברה", links: [
        { label: "האפליקציה", href: "/download" },
        { label: "BizControl ב־App Store", href: APP_STORE_URL, external: true },
        { label: "תמיכה", href: LEGAL.support, external: true },
        { label: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}`, external: true },
    ] },
    { title: "מדיניות", links: [
        { label: "תנאי שימוש", href: LEGAL.terms, external: true },
        { label: "מדיניות פרטיות", href: LEGAL.privacy, external: true },
        { label: "ביטולים וחיובים", href: LEGAL.billing, external: true },
        { label: "הצהרת נגישות", href: LEGAL.accessibility },
    ] },
];

export default function SiteFooter() {
    return (
        <footer className="s-footer">
            <div className="s-wrap">
                <div className="s-footer__grid">
                    <div className="s-footer__brand">
                        <Link href="/" className="s-brand">
                            {/* eslint-disable-next-line @next/next/no-img-element -- the original logo for dark grounds, as it is */}
                            <img src="/logo-light.png" alt="" width={44} height={39} />
                            <span>BizControl</span>
                        </Link>
                        <p>מערכת לניהול עסקי שירות, ו־BizFind — המקום שבו לקוחות מוצאים אותם.</p>
                    </div>
                    {COLUMNS.map(c => (
                        <div key={c.title}>
                            <h3>{c.title}</h3>
                            <ul>
                                {c.links.map(l => (
                                    <li key={l.label}>
                                        {l.external ? <a href={l.href}>{l.label}</a> : <Link href={l.href}>{l.label}</Link>}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
                <div className="s-footer__bottom">
                    <span>© {new Date().getFullYear()} BizControl</span>
                    <span>BizFind הוא שירות של BizControl</span>
                    <span>BizControl מופעלת על ידי כהן נאור ישראל</span>
                </div>
            </div>
        </footer>
    );
}
