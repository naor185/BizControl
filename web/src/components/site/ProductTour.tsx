"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { BellRing, CalendarDays, Check, ChevronLeft, CreditCard, Gift, Sparkles, type LucideIcon } from "lucide-react";
import { Laptop } from "@/components/site/Devices";

// BizControl, one part at a time — each tab a real screen of the app (made-up data) and only what the app does today.
const PARTS: { key: string; tab: string; icon: LucideIcon; title: string; text: string; points: string[]; pic: string; alt: string }[] = [
    {
        key: "calendar", tab: "יומן", icon: CalendarDays, title: "יומן שמסודר מעצמו",
        text: "תורים לפי עובד, שירות ומשך — ביום, בשבוע ובחודש. גוררים תור כדי להזיז אותו, ורואים על התור אם שולמה מקדמה.",
        points: ["כל העובדים ביומן אחד, או כל עובד לבד", "הפסקות וימים סגורים ביומן", "לקוחות קובעים תור אונליין מעמוד העסק ב־BizFind"],
        pic: "/site/calendar-desktop.webp", alt: "יומן התורים של BizControl בתצוגת שבוע, עם תורים של כמה עובדים",
    },
    {
        key: "reminders", tab: "תזכורות", icon: BellRing, title: "פחות ביטולים, בלי לרדוף אחרי לקוחות",
        text: "אישור תור, ותזכורות שבוע, שלושה ימים ויום לפני, בבוקר התור ושעתיים לפני — בוואטסאפ ובמייל, לבד. כל הודעה מפעילים או מכבים, ואת הנוסח כותבים בעצמכם.",
        points: ["אישור תור עם כתובת, ניווט ומדיניות ביטול", "בקשת מקדמה עם קישור תשלום", "הודעה ליום ההולדת, עם הטבה"],
        pic: "/site/messages-desktop.webp", alt: "מסך ההודעות ללקוחות: אישור תור, בקשת מקדמה ותזכורות, כל אחת עם מתג",
    },
    {
        key: "pos", tab: "קופה", icon: CreditCard, title: "קופה, מקדמות וקישורי תשלום",
        text: "מוכרים שירות או מוצר, מקבלים תשלום — כרטיס אשראי, ביט, מזומן או העברה — והלקוח מקבל קבלה. קישור תשלום שולחים בוואטסאפ, והתשלום נרשם לבד.",
        points: ["לכל מכירה — מי מכר", "קופונים ונקודות מועדון ישר בקופה", "מקדמה ששולמה מסומנת על התור"],
        pic: "/site/pos-desktop.webp", alt: "הקופה של BizControl עם שני מוצרים בעגלה ובחירת אמצעי תשלום",
    },
    {
        key: "club", tab: "לקוחות ומועדון", icon: Gift, title: "לקוחות שחוזרים",
        text: "כרטיס לכל לקוח — היסטוריה, תשלומים, תמונות והערות. מועדון לקוחות עם נקודות, קופונים, הטבת יום הולדת וכרטיסי מתנה, מחובר לקופה.",
        points: ["הצהרת בריאות שהלקוח חותם עליה באצבע", "הודעות תפוצה לפי קבוצה, עם הסרה מדיוור", "ייבוא לקוחות ממערכת קודמת"],
        pic: "/site/clients-desktop.webp", alt: "רשימת הלקוחות של BizControl עם חברי מועדון",
    },
    {
        key: "viki", tab: "ויקי", icon: Sparkles, title: "ויקי — מה לעשות היום",
        text: "לוח הבקרה מראה את העסק במבט אחד: הכנסות, תפוסה, תורים ולידים. ויקי, העוזרת של המערכת, מציעה מה לעשות עכשיו — חלון פנוי למלא, מקדמה שעוד לא שולמה.",
        points: ["הכנסות ותפוסה מול התקופה הקודמת", "לידים מכל מקור במקום אחד", "בקשות תור ודיווחי תשלום שמחכים לאישור"],
        pic: "/site/dashboard-desktop.webp", alt: "לוח הבקרה של BizControl עם הכנסות החודש, תפוסת היום והמלצות של ויקי",
    },
];

export default function ProductTour() {
    const [at, setAt] = useState(0);
    const id = useId();
    const part = PARTS[at];
    const move = (i: number) => setAt((i + PARTS.length) % PARTS.length);

    return (
        <>
            <div className="s-tabs" role="tablist" aria-label="חלקי המערכת"
                 onKeyDown={e => {
                     if (e.key === "ArrowLeft") { e.preventDefault(); move(at + 1); }
                     if (e.key === "ArrowRight") { e.preventDefault(); move(at - 1); }
                 }}>
                {PARTS.map((p, i) => {
                    const Icon = p.icon;
                    return (
                        <button key={p.key} type="button" role="tab" id={`${id}-${p.key}`} aria-selected={i === at}
                                aria-controls={`${id}-panel`} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>
                            <Icon aria-hidden /> {p.tab}
                        </button>
                    );
                })}
            </div>
            <div className="s-tour" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${part.key}`}>
                <div className="s-tour__copy" key={`c-${part.key}`}>
                    <h3 className="s-h2" style={{ fontSize: "clamp(1.6rem, 1.2rem + 1.6vw, 2.4rem)" }}>{part.title}</h3>
                    <p>{part.text}</p>
                    <ul className="s-checks">
                        {part.points.map(t => <li key={t}><Check aria-hidden /> {t}</li>)}
                    </ul>
                    <Link href="/features" className="s-link">כל מה שיש במערכת <ChevronLeft aria-hidden /></Link>
                </div>
                <div className="s-tour__pic" key={`p-${part.key}`}>
                    <Laptop src={part.pic} alt={part.alt} />
                </div>
            </div>
        </>
    );
}
