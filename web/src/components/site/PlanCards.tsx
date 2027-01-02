import { Check, ChevronLeft } from "lucide-react";
import { SUPPORT_EMAIL, featureLine, shekels, type Plan } from "@/lib/site";

// The plans as the superadmin set them (GET /api/marketplace/plans) — names, prices and what each includes come from
// there; the trial is a registration period, not a fourth public package.
const HIDDEN = new Set(["trial_days"]);          // the trial's internal day count — the card says "30 יום" from `days`

export default function PlanCards({ plans, joinUrl, full = false }: { plans: Plan[]; joinUrl: string; full?: boolean }) {
    const paid = plans.filter(p => !p.is_trial);
    const trial = plans.find(p => p.is_trial);
    if (!paid.length) {
        return (
            <p className="s-lead" style={{ textAlign: "center", marginInline: "auto" }}>
                המחירים מתעדכנים כרגע. אפשר להתחיל בחודש ראשון חינם — <a href={joinUrl} className="s-link">להצטרפות</a>
            </p>
        );
    }
    return (
        <div className="s-plans">
            {paid.map(p => {
                const on = p.features.filter(f => f.enabled && !HIDDEN.has(f.key));
                const priority = ["crm", "calendar", "pos", "online_booking", "staff_seats", "whatsapp", "invoice_ai_scan", "customer_club", "multi_location"];
                const rank = (key: string) => { const i = priority.indexOf(key); return i < 0 ? priority.length : i; };
                const lines = [...on].sort((a, b) => rank(a.key) - rank(b.key)).slice(0, full ? 9 : 6);
                const talk = p.key === "enterprise";
                const free = !talk && !!trial;
                return (
                    <article key={p.key} className={`s-plan${p.key === "pro" ? " s-plan--main" : ""}`}>
                        {free && <span className="s-plan__tag">חודש ראשון חינם</span>}
                        <h3 className="s-plan__name">{p.label}</h3>
                        <div>
                            <div className="s-plan__price">
                                <b>{shekels(p.price_ils)}</b>
                                <span>לחודש</span>
                            </div>
                            <p className="s-note" style={{ marginTop: "0.4rem" }}>
                                לפני מע״מ · בלי התחייבות
                            </p>
                        </div>
                        <ul className="s-plan__lines">
                            {lines.map(f => <li key={f.key}><Check aria-hidden /> {featureLine(f)}</li>)}

                        </ul>
                        {talk
                            ? <a className="s-btn s-btn--ghost" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`מסלול ${p.label}`)}`}>דברו איתנו</a>
                            : <a className={`s-btn ${p.key === "pro" ? "s-btn--primary" : "s-btn--ghost"}`} href={joinUrl}>
                                {free ? `מתחילים ${trial?.days ?? 30} יום חינם` : "להצטרפות"} <ChevronLeft aria-hidden />
                              </a>}
                    </article>
                );
            })}
        </div>
    );
}
