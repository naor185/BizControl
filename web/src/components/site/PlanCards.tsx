import { Check, ChevronLeft, Minus } from "lucide-react";
import { SUPPORT_EMAIL, featureLine, shekels, type Plan } from "@/lib/site";

// The plans as the superadmin set them (GET /api/marketplace/plans) — names, prices and what each includes come from
// there; nothing about a plan is typed here. Every business starts with the free month (the one sign-up), so every
// card's button is that start; a plan with nothing listed is "talk to us".
const HIDDEN = new Set(["trial_days"]);          // the trial's internal day count — the card says "30 יום" from `days`

export default function PlanCards({ plans, joinUrl, full = false }: { plans: Plan[]; joinUrl: string; full?: boolean }) {
    if (!plans.length) {
        return (
            <p className="s-lead" style={{ textAlign: "center", marginInline: "auto" }}>
                המחירים מתעדכנים כרגע. אפשר להתחיל בחודש ראשון חינם — <a href={joinUrl} className="s-link">להצטרפות</a>
            </p>
        );
    }
    return (
        <div className="s-plans">
            {plans.map(p => {
                const on = p.features.filter(f => f.enabled && !HIDDEN.has(f.key));
                const off = full ? p.features.filter(f => !f.enabled && !HIDDEN.has(f.key)) : [];
                const lines = full ? on : on.slice(0, 6);
                const talk = !p.is_trial && on.length === 0;
                return (
                    <article key={p.key} className={`s-plan${p.is_trial ? " s-plan--main" : ""}`}>
                        {p.is_trial && <span className="s-plan__tag">מתחילים כאן</span>}
                        <h3 className="s-plan__name">{p.label}</h3>
                        <div>
                            <div className="s-plan__price">
                                <b>{p.is_trial ? shekels(0) : shekels(p.price_ils)}</b>
                                <span>{p.is_trial ? `ל־${p.days} יום` : "לחודש"}</span>
                            </div>
                            <p className="s-note" style={{ marginTop: "0.4rem" }}>
                                {p.is_trial ? "כל המערכת פתוחה, בלי כרטיס אשראי" : "לפני מע״מ · בלי התחייבות"}
                            </p>
                        </div>
                        <ul className="s-plan__lines">
                            {talk
                                ? <li><Check aria-hidden /> מסלול שמותאם לעסק — נדבר ונבנה אותו יחד</li>
                                : lines.map(f => <li key={f.key}><Check aria-hidden /> {featureLine(f)}</li>)}
                            {off.map(f => <li key={f.key} data-off="true"><Minus aria-hidden /> {f.label} — לא כלול</li>)}
                        </ul>
                        {talk
                            ? <a className="s-btn s-btn--ghost" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`מסלול ${p.label}`)}`}>דברו איתנו</a>
                            : <a className={`s-btn ${p.is_trial ? "s-btn--primary" : "s-btn--ghost"}`} href={joinUrl}>
                                {p.is_trial ? "מתחילים חודש חינם" : "מתחילים בחודש חינם"} <ChevronLeft aria-hidden />
                              </a>}
                    </article>
                );
            })}
        </div>
    );
}
