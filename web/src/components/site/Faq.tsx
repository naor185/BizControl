import { Plus } from "lucide-react";
import { LEGAL } from "@/lib/site";

// Questions a business owner asks before joining — each answer is how the system and its terms work today
// (the billing terms page, BizFind, the message quotas). Plain <details>: works with no script, keyboard included.
export type QA = { q: string; a: React.ReactNode };

export const OWNER_QUESTIONS: QA[] = [
    { q: "צריך כרטיס אשראי כדי להתחיל?", a: "לא. עסק קטן ופרו מתחילים בחודש ראשון חינם, כולל קופה, בלי כרטיס אשראי. סליקה דורשת חיבור נפרד לספק. לחברה גדולה פונים לנציג." },
    { q: "מה קורה אם בסוף החודש לא בוחרים מסלול?", a: "גישה למערכת הניהול נעצרת. הנתונים נשמרים ואפשר לחדש את המסלול ולהמשיך. אם התחלתם בכרטיס BizFind חינמי ושדרגתם לניסיון, בסיום הניסיון תחזרו לכרטיס החינמי בהתאם לתנאי המסלול." },
    { q: "יש התחייבות?", a: <>בתשלום חודשי — לא. מבטלים מתי שרוצים, והביטול נכנס לתוקף בסוף החודש ששולם. כל הפרטים ב<a href={LEGAL.billing}>תקנון הביטולים והחיובים</a>.</> },
    { q: "המערכת מתאימה לעסק שלי?", a: "BizControl בנויה לעסקי שירות שעובדים עם תורים: סטודיו, מספרה, ציפורניים, קוסמטיקה, לייזר, קליניקה, פילאטיס וחדר כושר. המערכת מדברת במילים של התחום שלך, ולסטודיו עם שיעורים יש גם מערכת שעות, כרטיסיות ומנויים." },
    { q: "איך הלקוחות שלי מקבלים תזכורות?", a: "בוואטסאפ, לבד, בזמנים שבוחרים — ובמייל ללקוחות שיש להם מייל. במסלולים עם אוטומציות יש מספר הודעות וואטסאפ בחודש; כשהן נגמרות, האישורים והתזכורות יוצאים במייל." },
    { q: "אפשר להעביר לקוחות ממערכת קודמת?", a: "כן. במערכת יש ייבוא נתונים, כדי שלא תתחילו מאפס." },
    { q: "המידע שלי מוגן?", a: "כל עסק מופרד לגמרי מהעסקים האחרים, ולכל עובד יש הרשאות לפי התפקיד שלו — הוא רואה רק את מה שמותר לו." },
    { q: "צריך להירשם כדי לחפש עסק ב־BizFind?", a: "לא. מחפשים, נכנסים לעמוד של עסק, מתקשרים או שולחים וואטסאפ — בלי הרשמה." },
];

export default function Faq({ items, title = "שאלות שבעלי עסקים שואלים" }: { items: QA[]; title?: string }) {
    return (
        <div className="s-faq">
            <div className="s-head" style={{ marginBottom: 0 }}>
                <h2 className="s-h2">{title}</h2>
                <p className="s-lead">לא מצאתם תשובה? כתבו לנו — <a className="s-link" href="mailto:support@biz-control.com">support@biz-control.com</a></p>
            </div>
            <div className="s-faq__list">
                {items.map(it => (
                    <details key={it.q} className="s-q">
                        <summary>{it.q}<Plus aria-hidden /></summary>
                        <p>{it.a}</p>
                    </details>
                ))}
            </div>
        </div>
    );
}
