"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, MapPin, Search } from "lucide-react";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import type { BusinessType } from "@/lib/site";

// The hero's three ways in — one line of the title each: find a business (BizFind's search), advertise a business
// (a page on BizFind), manage a business (BizControl). Picking one marks its line in the title and shows its next step.
const MODES = [
    { key: "find", tab: "אני מחפש עסק", line: "מוצאים עסק טוב." },
    { key: "advertise", tab: "אני רוצה לפרסם", line: "מפרסמים עסק." },
    { key: "manage", tab: "אני רוצה לנהל", line: "מנהלים עסק." },
] as const;
type Mode = (typeof MODES)[number]["key"];

export default function HeroModes({ bizfind, joinUrl, types }: { bizfind: string; joinUrl: string; types: BusinessType[] }) {
    const [mode, setMode] = useState<Mode>("find");
    const id = useId();
    const pick = (i: number) => setMode(MODES[(i + MODES.length) % MODES.length].key);

    return (
        <>
            <h1 className="s-hero__title">
                {MODES.map(m => <span key={m.key} className="s-hero__line" data-on={m.key === mode}>{m.line}</span>)}
            </h1>
            <p className="s-hero__sub">
                BizFind — חיפוש עסקים בכל הארץ. BizControl — כל הניהול של העסק במקום אחד. חשבון אחד, ומשלמים רק על מה שצריך.
            </p>

            <div className="s-modes" role="tablist" aria-label="מה מחפשים כאן?"
                 onKeyDown={e => {
                     const i = MODES.findIndex(m => m.key === mode);
                     if (e.key === "ArrowLeft") { e.preventDefault(); pick(i + 1); }
                     if (e.key === "ArrowRight") { e.preventDefault(); pick(i - 1); }
                 }}>
                {MODES.map(m => (
                    <button key={m.key} type="button" role="tab" id={`${id}-${m.key}`} aria-selected={m.key === mode}
                            aria-controls={`${id}-panel`} tabIndex={m.key === mode ? 0 : -1} onClick={() => setMode(m.key)}>
                        {m.tab}
                    </button>
                ))}
            </div>

            <div className="s-panel" key={mode} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${mode}`}>
                {mode === "find" && (
                    <>
                        <form className="s-search" action={`${bizfind}/explore`} method="get" role="search">
                            <label>
                                <Search aria-hidden />
                                <input name="q" placeholder="מה מחפשים? מספרה, קעקוע, ציפורניים…" aria-label="מה מחפשים" autoComplete="off" />
                            </label>
                            <label>
                                <MapPin aria-hidden />
                                <input name="city" placeholder="עיר" aria-label="עיר" autoComplete="address-level2" />
                            </label>
                            <button type="submit" className="s-btn s-btn--primary">חיפוש</button>
                        </form>
                        {types.length > 0 && (
                            <div className="s-chips">
                                <span>תחומים:</span>
                                {types.slice(0, 4).map(t => (
                                    <a key={t.key} className="s-chip" href={`${bizfind}/c/${encodeURIComponent(t.key)}`}>
                                        <BusinessTypeIcon name={t.icon} size={15} /> {t.label}
                                    </a>
                                ))}
                            </div>
                        )}
                    </>
                )}
                {mode === "advertise" && (
                    <>
                        <ol className="s-steps">
                            <li>נרשמים ומכניסים את פרטי העסק</li>
                            <li>מוסיפים שירותים, מחירים ותמונות</li>
                            <li>מופיעים בחיפוש — ולקוחות פונים או קובעים תור</li>
                        </ol>
                        <div className="s-actions">
                            <a href={`${bizfind}/for-business/register?plan=listing_free`} className="s-btn s-btn--primary s-btn--lg">פותחים כרטיס עסקי בחינם <ChevronLeft aria-hidden /></a>
                            <Link href="/advertise" className="s-link">איך זה עובד <ChevronLeft aria-hidden /></Link>
                        </div>
                    </>
                )}
                {mode === "manage" && (
                    <>
                        <ul className="s-checks s-checks--row">
                            <li><Check aria-hidden /> יומן ותורים</li>
                            <li><Check aria-hidden /> תזכורות בוואטסאפ</li>
                            <li><Check aria-hidden /> קופה ומועדון לקוחות</li>
                        </ul>
                        <div className="s-actions">
                            <a href={joinUrl} className="s-btn s-btn--primary s-btn--lg">מתחילים חודש חינם <ChevronLeft aria-hidden /></a>
                            <Link href="/features" className="s-link">כל מה שיש במערכת <ChevronLeft aria-hidden /></Link>
                        </div>
                    </>
                )}
            </div>
        </>
    );
}
