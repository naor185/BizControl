import { ChevronLeft } from "lucide-react";
import { JOIN_URL, SUPPORT_EMAIL } from "@/lib/site";

// The closing band on every site page — in the brand colour (the superadmin's), the start and a way to talk.
export default function ClosingBand({ title = "מוכנים להתחיל?", text = "חודש ראשון חינם, עם כל המערכת פתוחה. בלי כרטיס אשראי, בלי התחייבות.", href = JOIN_URL, buttonText = "מתחילים חודש חינם" }:
    { title?: string; text?: string; href?: string; buttonText?: string }) {
    return (
        <section className="s-section s-section--tight">
            <div className="s-wrap">
                <div className="s-cta">
                    <div>
                        <h2>{title}</h2>
                        <p>{text}</p>
                    </div>
                    <div className="s-actions">
                        <a href={href} className="s-btn s-btn--light s-btn--lg">{buttonText} <ChevronLeft aria-hidden /></a>
                        <a href={`mailto:${SUPPORT_EMAIL}`} className="s-btn s-btn--outline-light s-btn--lg">דברו איתנו</a>
                    </div>
                </div>
            </div>
        </section>
    );
}
