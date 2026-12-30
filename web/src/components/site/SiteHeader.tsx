"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ChevronLeft, Menu, X } from "lucide-react";
import { BIZFIND, JOIN_URL, LOGIN_URL } from "@/lib/site";

// The site's top bar: the logo (as it is — the brand rule), the pages, sign-in and joining. On a phone the pages fold
// into a menu under the bar. A signed-in owner gets "למערכת" in place of "התחברות".
const NAV = [
    { href: BIZFIND, label: "חיפוש עסקים", external: true },
    { href: "/features", label: "BizControl" },
    { href: "/advertise", label: "פרסום ב־BizFind" },
    { href: "/pricing", label: "מחירים" },
    { href: "/download", label: "האפליקציה" },
];

// signed in = a token in this browser (read after the page is up; on the server — and for a visitor — false)
const onStorage = (cb: () => void) => { window.addEventListener("storage", cb); return () => window.removeEventListener("storage", cb); };
const hasToken = () => { try { return !!localStorage.getItem("bizcontrol_token"); } catch { return false; } };

export default function SiteHeader() {
    const pathname = usePathname();
    const [open, setOpen] = useState(false);
    const signedIn = useSyncExternalStore(onStorage, hasToken, () => false);
    const close = () => setOpen(false);

    return (
        <header className="s-header">
            <div className="s-wrap s-header__row">
                <Link href="/" className="s-brand" aria-label="BizControl — דף הבית">
                    {/* eslint-disable-next-line @next/next/no-img-element -- the original logo, as it is */}
                    <img src="/logo.png" alt="" width={44} height={39} />
                    <span>BizControl</span>
                </Link>
                <nav className="s-nav" aria-label="ראשי">
                    {NAV.map(n => n.external
                        ? <a key={n.href} href={n.href}>{n.label}</a>
                        : <Link key={n.href} href={n.href} aria-current={pathname === n.href ? "page" : undefined}>{n.label}</Link>)}
                </nav>
                <div className="s-header__end">
                    {signedIn
                        ? <Link href={LOGIN_URL} className="s-btn s-btn--quiet">למערכת</Link>
                        : <Link href={LOGIN_URL} className="s-btn s-btn--quiet">התחברות</Link>}
                    <a href={JOIN_URL} className="s-btn s-btn--primary">חודש ראשון חינם</a>
                    <button type="button" className="s-burger" aria-expanded={open} aria-controls="s-menu" aria-label={open ? "סגירת התפריט" : "פתיחת התפריט"}
                            onClick={() => setOpen(o => !o)}>
                        {open ? <X aria-hidden /> : <Menu aria-hidden />}
                    </button>
                </div>
            </div>
            <nav id="s-menu" className="s-menu" data-open={open} aria-label="תפריט">
                {NAV.map(n => n.external
                    ? <a key={n.href} href={n.href}>{n.label}<ChevronLeft size={18} aria-hidden /></a>
                    : <Link key={n.href} href={n.href} onClick={close} aria-current={pathname === n.href ? "page" : undefined}>{n.label}<ChevronLeft size={18} aria-hidden /></Link>)}
                {signedIn
                    ? <Link href={LOGIN_URL} onClick={close}>למערכת<ChevronLeft size={18} aria-hidden /></Link>
                    : <Link href={LOGIN_URL} onClick={close}>התחברות<ChevronLeft size={18} aria-hidden /></Link>}
            </nav>
        </header>
    );
}
