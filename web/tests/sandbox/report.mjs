// From a sandbox run's results to the two documents kept with the tests (Hebrew — the owner reads them):
//   ROUTES.md   — the tracker: every one of the 104 routes (and the role views), what was checked, on which screen size,
//                 what was missing; the redesign updates it as screens move to the new design.
//   BEHAVIOR.md — how the main business actions behave today: what each sends the server.
// usage: node report.mjs <runDir>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROUTES, ROLE_VIEWS } from "./routes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUN = process.argv[2];
const rows = fs.existsSync(path.join(RUN, "results.jsonl"))
    ? fs.readFileSync(path.join(RUN, "results.jsonl"), "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];
const iso = fs.existsSync(path.join(RUN, "isolation.json")) ? JSON.parse(fs.readFileSync(path.join(RUN, "isolation.json"), "utf8")) : null;

const ROLE = { owner: "בעלים", admin: "מנהל", artist: "עובד (אמן)", staff: "עובד (צוות)", superadmin: "סופר אדמין", customer: "לקוח", guest: "לא מחובר" };
const KIND = { page: "מסך", dynamic: "רשומה", token: "קישור אישי", redirect: "הפניה", auth: "כניסה" };
const APP = { web: "BizControl", bizfind: "BizFind" };

function cell(r, project) {
    const x = rows.find(y => y.type === "screen" && y.project === project && y.app === r.app && y.route === r.route && (y.view || null) === (r.view || null));
    if (!x) return { mark: "—", note: "" };
    const notes = [];
    if (x.blocked?.length) notes.push(`נחסמה פנייה החוצה (${x.blocked.length})`);
    if (x.pageErrors?.length) notes.push(`שגיאת דף: ${x.pageErrors[0].slice(0, 80)}`);
    if (x.unmocked?.length) notes.push(`חסרים נתוני דמה: ${x.unmocked.slice(0, 3).join(", ")}${x.unmocked.length > 3 ? ` (+${x.unmocked.length - 3})` : ""}`);
    if (x.redirected?.length) notes.push(`פנייה לכתובת ייצור קבועה בקוד — נענתה מקומית`);
    if (r.kind === "redirect") {
        const landed = x.finalUrl || "?";
        return { mark: "↪", note: `הגיע ל-${landed}${r.to ? ` (צפוי ${r.to})` : ""}${notes.length ? " · " + notes.join(" · ") : ""}` };
    }
    const mark = x.blocked?.length || x.pageErrors?.length ? "❌" : x.unmocked?.length ? "⚠️" : "✅";
    return { mark, note: notes.join(" · ") };
}

const all = [...ROUTES, ...ROLE_VIEWS];
const lines = [
    "# רשימת מעקב — כל הנתיבים",
    "",
    `נוצר אוטומטית מריצת סביבת הבדיקה המבודדת (${path.basename(RUN)}). 104 נתיבים (81 ב-BizControl, 23 ב-BizFind) ועוד תצוגות לפי תפקיד.`,
    "",
    "**סימנים:** ✅ צולם, נתוני דמה מלאים · ⚠️ צולם, חלק מהנתונים חסרים (המסך ביקש משהו שאין לו נתוני דמה) · ❌ שגיאה בדף או ניסיון פנייה החוצה · ↪ הפניה (נבדק לאן היא מובילה) · — לא נבדק בריצה הזו.",
    "",
    "**עמודות לשדרוג (ימולאו בשלבים הבאים):** מעטפת · ערכי עיצוב · רכיבים משותפים · טלפון · מחשב · נגישות.",
    "",
    "| # | אתר | נתיב | סוג | משתמש | מחשב | טלפון | הערות | עיצוב חדש |",
    "|---|---|---|---|---|---|---|---|---|",
];
all.forEach((r, i) => {
    const d = cell(r, "desktop"), m = cell(r, "mobile");
    const note = [...new Set([d.note, m.note].filter(Boolean))].join(" · ");
    lines.push(`| ${i + 1} | ${APP[r.app]} | \`${r.route}\`${r.view ? ` (${ROLE[r.role]})` : ""} | ${KIND[r.kind]} | ${ROLE[r.role]} | ${d.mark} | ${m.mark} | ${note} | — |`);
});
const screens = rows.filter(y => y.type === "screen");
const tally = (mark) => all.reduce((n, r) => n + ["desktop", "mobile"].filter(p => cell(r, p).mark === mark).length, 0);
lines.push("", "## סיכום הריצה", "",
    `- צילומים: ${tally("✅")} מלאים, ${tally("⚠️")} עם נתונים חלקיים, ${tally("❌")} עם שגיאה; ${tally("↪")} בדיקות הפניה; ${screens.length} בדיקות מסך בסך הכול.`);
if (iso) {
    lines.push(`- בידוד: ${iso.guards_on} תהליכי שרת רצו עם השומר; ${iso.blocked.length} ניסיונות פנייה החוצה (חייב להיות 0); ${iso.redirected_production_calls} פניות לכתובת ייצור שקבועה בקוד נענו מקומית ולא יצאו מהמחשב.`);
    if (iso.tooling_blocked?.length) lines.push(`- נחסמו גם פניות של כלי הפיתוח עצמם (לא האתר, לא נתונים): ${iso.tooling_blocked.map(p => `\`${p}\``).join(", ")}`);
    if (iso.redirected_paths.length) lines.push(`- כתובות ייצור קבועות בקוד שנתפסו: ${iso.redirected_paths.map(p => `\`${p}\``).join(", ")}`);
}
const missing = {};
for (const s of screens) for (const u of s.unmocked || []) missing[u] = (missing[u] || 0) + 1;
const top = Object.entries(missing).sort((a, b) => b[1] - a[1]);
if (top.length) lines.push("", "## בקשות בלי נתוני דמה (להשלמה לפני השלב שנוגע במסך)", "", ...top.map(([p, n]) => `- \`${p}\` — ${n} פעמים`));
fs.writeFileSync(path.join(HERE, "ROUTES.md"), lines.join("\n") + "\n");

const flows = rows.filter(y => y.type === "flow");
const b = ["# התנהגות הפעולות העסקיות המרכזיות — לפני השדרוג", "",
    `תועד אוטומטית בסביבת הבדיקה המבודדת (${path.basename(RUN)}), בנתוני דמה. לכל פעולה: מה עושים במסך, ומה המסך שולח לשרת. מסך מעוצב מחדש חייב לשלוח בדיוק את אותו הדבר.`,
    "", "ההיגיון העסקי בשרת (חישובי הנחה, נקודות, קופונים, מקדמות, הרשאות) מכוסה גם ב-513 בדיקות השרת הקיימות (`tests/`).", ""];
if (!flows.length) b.push("_לא תועדו פעולות בריצה הזו._");
for (const f of flows) {
    b.push(`## ${f.name} (${f.project === "mobile" ? "טלפון" : "מחשב"})`, "", `**שלבים:** ${f.steps.join(" ← ")}`, "");
    if (f.request) b.push(`**נשלח לשרת:** \`${f.request.method} ${f.request.path}\``, "", "```json", JSON.stringify(f.request.body, null, 2), "```", "");
    if (f.after) b.push(`**אחרי:** ${f.after}`, "");
}
fs.writeFileSync(path.join(HERE, "BEHAVIOR.md"), b.join("\n") + "\n");
console.log(`[sandbox] ROUTES.md and BEHAVIOR.md written (${screens.length} screens, ${flows.length} flows)`);
