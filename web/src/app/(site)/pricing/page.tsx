import type { Metadata } from "next";
import { Check, Clock, Minus } from "lucide-react";
import PlanCards from "@/components/site/PlanCards";
import Faq, { OWNER_QUESTIONS } from "@/components/site/Faq";
import ClosingBand from "@/components/site/ClosingBand";
import { JOIN_URL, LEGAL, getPlans, type Plan } from "@/lib/site";

export const metadata: Metadata = {
    title: "מחירים",
    description: "מתחילים בחודש ראשון חינם, עם כל המערכת פתוחה. אחר כך בוחרים מסלול — לחודש, לפני מע״מ, בלי התחייבות.",
    alternates: { canonical: "/pricing" },
};

const HIDDEN = new Set(["trial_days"]);

// one row per feature any paid plan lists (in the order they first appear), one column per paid plan
function comparison(plans: Plan[]) {
    const paid = plans.filter(p => !p.is_trial);
    const rows: { key: string; label: string }[] = [];
    for (const p of paid) for (const f of p.features) {
        if (!HIDDEN.has(f.key) && !rows.some(r => r.key === f.key)) rows.push({ key: f.key, label: f.label });
    }
    return { paid, rows };
}

export default async function PricingPage() {
    const plans = await getPlans();
    const { paid, rows } = comparison(plans);
    return (
        <>
            <section className="s-pagehead s-wrap s-enter">
                <h1>מחירים</h1>
                <p className="s-lead">מתחילים בחודש ראשון חינם, עם כל המערכת פתוחה. אחר כך בוחרים מסלול — לחודש, לפני מע״מ, בלי התחייבות.</p>
            </section>

            <section className="s-wrap" style={{ paddingBottom: "clamp(3.5rem, 2rem + 4vw, 6rem)" }}>
                <PlanCards plans={plans} joinUrl={JOIN_URL} full />
                <ul className="s-trust" style={{ justifyContent: "center", marginTop: "1.75rem", listStyle: "none", padding: 0 }}>
                    <li><span><Check aria-hidden /> מבטלים מתי שרוצים — הביטול בסוף החודש ששולם</span></li>
                    <li><span><Check aria-hidden /> עוברים מסלול בכל עת</span></li>
                    <li><span><Check aria-hidden /> <a href={LEGAL.billing}>תקנון הביטולים והחיובים</a></span></li>
                </ul>
            </section>

            {rows.length > 0 && (
                <section className="s-section s-section--paper" aria-labelledby="compare-title">
                    <div className="s-wrap">
                        <div className="s-head">
                            <h2 id="compare-title" className="s-h2">מה כלול בכל מסלול</h2>
                        </div>
                        <div className="s-table-wrap">
                            <table className="s-table">
                                <thead>
                                    <tr>
                                        <th scope="col">יכולת</th>
                                        {paid.map(p => <th key={p.key} scope="col">{p.label}</th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map(r => (
                                        <tr key={r.key}>
                                            <th scope="row">{r.label}</th>
                                            {paid.map(p => {
                                                const f = p.features.find(x => x.key === r.key);
                                                if (!p.features.length) return <td key={p.key} className="s-note">בהתאמה</td>;
                                                if (!f || !f.enabled) return <td key={p.key}><Minus className="s-no" aria-label="לא כלול" /></td>;
                                                return <td key={p.key}>{f.limit ? `עד ${f.limit}` : <Check className="s-yes" aria-label="כלול" />}</td>;
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="s-note" style={{ marginTop: "1rem" }}>
                            לכל מסלול עם אוטומציות יש מספר הודעות וואטסאפ בחודש. כשהן נגמרות, האישורים והתזכורות יוצאים במייל.
                        </p>
                    </div>
                </section>
            )}

            <section className="s-section" aria-labelledby="ads-title">
                <div className="s-wrap">
                    <div className="s-card" style={{ maxWidth: 760, marginInline: "auto" }}>
                        <div className="s-card__top">
                            <h2 id="ads-title" className="s-h3">פרסום ב־BizFind</h2>
                            <span className="s-soon"><Clock aria-hidden /> מסלולים נפרדים בקרוב</span>
                        </div>
                        <p style={{ color: "var(--foreground-muted)" }}>
                            עמוד לעסק ב־BizFind כלול במסלולים של BizControl. מסלול פרסום בלבד וקידום בתוצאות החיפוש יגיעו בקרוב — כשיגיעו,
                            המחירים שלהם יופיעו כאן.
                        </p>
                    </div>
                </div>
            </section>

            <section className="s-section s-section--paper" aria-label="שאלות נפוצות">
                <div className="s-wrap"><Faq items={OWNER_QUESTIONS.slice(0, 5)} title="שאלות על המחירים" /></div>
            </section>

            <ClosingBand />
        </>
    );
}
