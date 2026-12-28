"use client";
// The design system's showcase — every token and component, in every state, in the chosen direction (Platform theme) or in
// the superadmin's theme as it is set today (the switch at the top — the system follows whatever the superadmin picks,
// and keeps it readable). Synthetic examples only.
import { useEffect, useState } from "react";
import {
    Bell, CalendarDays, CalendarPlus, Copy, Home, LayoutGrid, MessageCircle, MoreVertical, Pencil, Plus, Search,
    ShoppingCart, Trash2, Users, UserRound, Wallet,
} from "lucide-react";
import {
    Alert, Avatar, Badge, Button, Card, CardContent, CardFooter, CardHeader, DataTable, EmptyState, ErrorState, Field,
    IconButton, Input, List, ListRow, Loading, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Metric, Modal,
    ModalClose, ModalContent, ModalTrigger, NavItem, PageHeader, SearchField, Section, Select, Skeleton, StatusBadge,
    StatusDot, TabBarItem, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, Toolbar, type Column,
} from "@/components/ui";
import { platformThemeVars } from "@/lib/platformThemeVars";
import { contrast } from "@/lib/design/contrast";

const CHOSEN_THEME = {
    primary: "#733912", secondary: "#ffffff", accent: "#000000", background: "#ffffff", surface: "#ffffff",
    text: "#1c2321", text_muted: "#5a6561", heading_font: "Assistant", body_font: "Assistant",
};

type Pay = { id: string; date: string; client: string; what: string; method: string; amount: string; state: "paid" | "pending" | "refunded" };
const PAYMENTS: Pay[] = [
    { id: "1", date: "15.12", client: "שקד אלמוג", what: "קעקוע", method: "אשראי", amount: "₪800", state: "paid" },
    { id: "2", date: "14.12", client: "גל אביטן", what: "מקדמה · פירסינג", method: "ביט", amount: "₪50", state: "paid" },
    { id: "3", date: "13.12", client: "יעל פרנקו", what: "מקדמה · קעקוע", method: "מזומן", amount: "₪200", state: "pending" },
    { id: "4", date: "08.12", client: "נועה שגב", what: "קעקוע", method: "העברה", amount: "₪300", state: "refunded" },
];
const STATE = { paid: ["success", "שולם"], pending: ["warning", "לאישור"], refunded: ["danger", "זוכה"] } as const;
const COLUMNS: Column<Pay>[] = [
    { key: "client", header: "לקוח", cell: r => r.client, narrow: "title" },
    { key: "date", header: "תאריך", cell: r => r.date, narrow: "subtitle" },
    { key: "what", header: "עבור", cell: r => r.what, narrow: "subtitle" },
    { key: "method", header: "אמצעי", cell: r => r.method, narrow: "hidden" },
    { key: "amount", header: "סכום", cell: r => r.amount, numeric: true, narrow: "end" },
    { key: "state", header: "מצב", cell: r => <StatusBadge size="sm" tone={STATE[r.state][0]}>{STATE[r.state][1]}</StatusBadge>, narrow: "end" },
];

const TOKENS: { name: string; cls: string; use: string; text?: boolean }[] = [
    { name: "canvas", cls: "bg-canvas", use: "רקע המסך" },
    { name: "surface", cls: "bg-surface", use: "כרטיסים, חלונות, שדות" },
    { name: "surface-muted", cls: "bg-surface-muted", use: "אזור שקט בתוך כרטיס" },
    { name: "line", cls: "bg-line", use: "מסגרות וקווי הפרדה" },
    { name: "ink", cls: "bg-ink", use: "טקסט ראשי", text: true },
    { name: "ink-muted", cls: "bg-ink-muted", use: "טקסט משני", text: true },
    { name: "brand", cls: "bg-brand", use: "הפעולה הראשית" },
    { name: "brand-text", cls: "bg-brand-text", use: "קישור, נבחר", text: true },
    { name: "brand-soft", cls: "bg-brand-soft", use: "רקע של נבחר" },
    { name: "success", cls: "bg-success", use: "שולם, הסתיים", text: true },
    { name: "warning", cls: "bg-warning", use: "ממתין למשהו", text: true },
    { name: "danger", cls: "bg-danger", use: "נכשל, בוטל, זוכה", text: true },
    { name: "info", cls: "bg-info", use: "מידע ניטרלי", text: true },
];

function Swatch({ t, theme }: { t: (typeof TOKENS)[number]; theme: string }) {
    const [ratio, setRatio] = useState<number | null>(null);
    // the colour as the page paints it now (the theme just switched) — its contrast on white, measured after paint
    useEffect(() => {
        if (!t.text) return;
        const frame = requestAnimationFrame(() => {
            const el = document.querySelector(`[data-swatch="${t.name}"]`) as HTMLElement | null;
            const m = el && getComputedStyle(el).backgroundColor.match(/\d+(\.\d+)?/g);
            if (!m) return;
            setRatio(contrast("#" + m.slice(0, 3).map(v => Math.round(Number(v)).toString(16).padStart(2, "0")).join(""), "#ffffff"));
        });
        return () => cancelAnimationFrame(frame);
    }, [t, theme]);
    return (
        <div className="flex items-center gap-3">
            <span data-swatch={t.name} className={`size-11 shrink-0 rounded-control border border-line ${t.cls}`} />
            <div className="min-w-0">
                <div className="font-mono text-small font-semibold text-ink" dir="ltr">{t.name}</div>
                <div className="text-small text-ink-muted">{t.use}{ratio != null && <> · <span dir="ltr">{ratio.toFixed(1)}:1</span> על לבן</>}</div>
            </div>
        </div>
    );
}

function Block({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
    return (
        <Section title={title} description={note} className="scroll-mt-6" >
            <div id={id}><Card><CardContent className="grid gap-5">{children}</CardContent></Card></div>
        </Section>
    );
}

export default function Showcase() {
    const [theme, setTheme] = useState<"chosen" | "current">("chosen");
    const [q, setQ] = useState("");
    // the chosen direction on the whole page (as ThemeProvider puts the superadmin's) — so the derived tokens and the
    // windows that open over the page follow it too; "as in the superadmin today" puts the page's own back
    useEffect(() => {
        if (theme !== "chosen") return;
        const vars = platformThemeVars(CHOSEN_THEME);
        const root = document.documentElement;
        const before = Object.fromEntries(Object.keys(vars).map(k => [k, root.style.getPropertyValue(k)]));
        const apply = () => Object.entries(vars).forEach(([k, v]) => { if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v); });
        apply();
        const watch = new MutationObserver(apply);              // the theme answer arriving later doesn't undo it
        watch.observe(root, { attributes: true, attributeFilter: ["style"] });
        return () => {
            watch.disconnect();
            Object.entries(before).forEach(([k, v]) => (v ? root.style.setProperty(k, v) : root.style.removeProperty(k)));
        };
    }, [theme]);

    return (
        <div className="min-h-dvh bg-canvas text-ink" data-ds-theme={theme}>
            <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6">
                <PageHeader title="מערכת העיצוב — BizControl 2.0"
                    subtitle="כל הרכיבים המשותפים, בכל המצבים. עמוד פנימי לבדיקה — לא מופיע ללקוחות."
                    actions={
                        <Tabs value={theme} onValueChange={v => setTheme(v as typeof theme)}>
                            <TabsList variant="segment" label="ערכת צבעים">
                                <TabsTrigger value="chosen">Platform theme (נבחר)</TabsTrigger>
                                <TabsTrigger value="current">כמו בסופר אדמין היום</TabsTrigger>
                            </TabsList>
                        </Tabs>
                    } />

                <Block id="colors" title="צבעים" note="כל צבע במערכת מגיע מכאן. המותג נלקח מהסופר אדמין; קווים, רקעים שקטים וגווני טקסט נגזרים ממנו ומהטקסט. צבעי המצב קבועים ותמיד באים עם מילה או אייקון.">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{TOKENS.map(t => <Swatch key={t.name} t={t} theme={theme} />)}</div>
                </Block>

                <Block id="type" title="טיפוגרפיה" note="גופן אחד (Assistant בכיוון שנבחר — נקבע בסופר אדמין), סולם אחד של גדלים.">
                    <div className="grid gap-3">
                        <div className="text-display font-extrabold tracking-tight">display · בוקר טוב, דנה</div>
                        <div className="text-title font-extrabold">title · כותרת עמוד</div>
                        <div className="text-heading font-bold">heading · כותרת אזור</div>
                        <div className="text-body">body · הטקסט הרגיל של המערכת — קריא בטלפון ובמחשב, בשורות לא ארוכות מדי.</div>
                        <div className="text-small text-ink-muted">small · שורה משנית, הסבר קצר מתחת לשדה</div>
                        <div className="text-caption text-ink-muted">caption · תווית קטנה, תאריך בטבלה</div>
                        <div className="text-title font-extrabold tabular-nums" dir="ltr">₪18,450 · 09:30</div>
                    </div>
                </Block>

                <Block id="space" title="ריווח, פינות וצללים" note="ריווח בקפיצות של 4px (4, 8, 12, 16, 24, 32). שלוש פינות: פקד, כרטיס, חלון. כמעט בלי צללים — רק לחלון ולתפריט.">
                    <div className="flex flex-wrap items-end gap-4">
                        {[1, 2, 3, 4, 6, 8].map(s => (
                            <div key={s} className="grid justify-items-center gap-1"><span className="block bg-brand-soft-strong" style={{ width: s * 4, height: s * 4 }} /><span className="text-caption text-ink-muted">{s * 4}px</span></div>
                        ))}
                        <div className="grid justify-items-center gap-1"><span className="block size-14 rounded-control border border-line-strong" /><span className="text-caption text-ink-muted">control 10</span></div>
                        <div className="grid justify-items-center gap-1"><span className="block size-14 rounded-card border border-line-strong" /><span className="text-caption text-ink-muted">card 12</span></div>
                        <div className="grid justify-items-center gap-1"><span className="block size-14 rounded-dialog border border-line-strong" /><span className="text-caption text-ink-muted">dialog 16</span></div>
                        <div className="grid justify-items-center gap-1"><span className="block size-14 rounded-card bg-surface shadow-raised" /><span className="text-caption text-ink-muted">raised</span></div>
                        <div className="grid justify-items-center gap-1"><span className="block size-14 rounded-card bg-surface shadow-overlay" /><span className="text-caption text-ink-muted">overlay</span></div>
                    </div>
                </Block>

                <Block id="icons" title="אייקונים" note="ספרייה אחת (Lucide), קו אחד (1.75), שלושה גדלים: 16 בתוך טקסט, 18–20 בכפתורים, 22 בתפריט התחתון.">
                    <div className="flex flex-wrap items-center gap-5 text-ink">
                        {[Home, CalendarDays, ShoppingCart, Users, UserRound, Wallet, Bell, Search, MessageCircle].map((I, i) => <I key={i} className="size-5" strokeWidth={1.75} aria-hidden />)}
                        <span className="text-small text-ink-muted">·</span>
                        <CalendarDays className="size-4" strokeWidth={1.75} aria-hidden /><CalendarDays className="size-5" strokeWidth={1.75} aria-hidden /><CalendarDays className="size-5.5" strokeWidth={1.75} aria-hidden />
                    </div>
                </Block>

                <Block id="buttons" title="כפתורים" note="פעולה ראשית אחת בכל מסך (מלא בצבע המותג). כל השאר שקטים. אדום רק למה שמוחק.">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button><Plus aria-hidden />תור חדש</Button>
                        <Button variant="secondary">טיוטה</Button>
                        <Button variant="ghost">ביטול</Button>
                        <Button variant="quiet">עוד</Button>
                        <Button variant="danger"><Trash2 aria-hidden />מחיקה</Button>
                        <Button variant="link">לכל התשלומים</Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm">קטן</Button><Button>רגיל</Button><Button size="lg">גדול</Button>
                        <Button loading>שומר…</Button><Button disabled>לא זמין</Button>
                        <IconButton label="עריכה" variant="secondary"><Pencil aria-hidden /></IconButton>
                        <IconButton label="העתקה"><Copy aria-hidden /></IconButton>
                    </div>
                </Block>

                <Block id="fields" title="שדות" note="לכל שדה תווית, הסבר ושגיאה — קשורים אליו לקורא מסך. תאריך ושעה תמיד דרך בוחר המערכת (PickerBox), לא שדה כזה.">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="שם השירות" hint="כך יופיע ללקוחות בקביעת תור" required><Input defaultValue="קעקוע קטן" /></Field>
                        <Field label="מחיר" error="המחיר צריך להיות 0 או יותר"><Input defaultValue="-50" inputMode="decimal" dir="ltr" className="text-page-start" /></Field>
                        <Field label="איש צוות"><Select defaultValue="1"><option value="1">דנה כהן</option><option value="2">רון לוי</option></Select></Field>
                        <Field label="לא זמין" hint="שדה נעול"><Input disabled defaultValue="0500000001" dir="ltr" className="text-page-start" /></Field>
                        <Field label="הערה" className="sm:col-span-2"><Textarea placeholder="הערה לשימוש פנימי — לא מוצגת ללקוח" /></Field>
                        <SearchField value={q} onChange={setQ} label="חיפוש לקוח" placeholder="חיפוש לפי שם או טלפון" className="sm:col-span-2" />
                    </div>
                </Block>

                <Block id="status" title="תוויות ומצבים" note="משמעות אחת לכל צבע, בכל המערכת — עם מילה ואייקון, אף פעם רק צבע.">
                    <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone="success">שולם</StatusBadge>
                        <StatusBadge tone="warning">ממתין למקדמה</StatusBadge>
                        <StatusBadge tone="danger">בוטל</StatusBadge>
                        <StatusBadge tone="info">נקבע</StatusBadge>
                        <Badge tone="brand">חברת מועדון</Badge>
                        <Badge>קעקוע</Badge>
                        <Badge tone="outline">טיוטה</Badge>
                        <span className="inline-flex items-center gap-2 text-small text-ink-muted"><StatusDot tone="warning" label="ממתין למקדמה" /> נקודה לחלל צר (בלוק ביומן)</span>
                    </div>
                </Block>

                <Section title="כרטיסים ומדדים" description="מדד אחד לכל מספר שחשוב: השם, המספר, השינוי והמשמעות. בלי קוביות צבעוניות.">
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Metric label="הכנסות החודש" value="₪18,450" delta={12} deltaLabel="מהחודש הקודם" icon={Wallet} />
                        <Metric label="תורים היום" value="3" hint="55% מהיומן מלא" icon={CalendarDays} />
                        <Metric label="מקדמות ממתינות" value="2" hint="₪700 לתורים של מחר" />
                        <Metric label="לקוחות חדשים" value="7" delta={-8} deltaLabel="מהחודש הקודם" icon={Users} />
                    </div>
                    <div className="grid gap-4 lg:grid-cols-2">
                        <Card>
                            <CardHeader title="התורים של היום" description="יום רביעי, 16 בדצמבר" action={<Button variant="link" size="sm">ליומן</Button>} />
                            <List label="התורים של היום">
                                <ListRow leading={<Avatar name="מיכל רוזן" color="#3b82f6" />} title="מיכל רוזן" subtitle="09:30 · ביקורת · דנה כהן" trailing={<StatusBadge size="sm" tone="success">הסתיים</StatusBadge>} onClick={() => {}} />
                                <ListRow leading={<Avatar name="עומר דהן" color="#3b82f6" />} title="עומר דהן" subtitle="12:00 · קעקוע · דנה כהן" trailing={<StatusBadge size="sm" tone="warning">ממתין למקדמה</StatusBadge>} onClick={() => {}} />
                                <ListRow leading={<Avatar name="אלכסנדר קרמר-וולקוביץ" color="#ec4899" />} title="אלכסנדר קרמר-וולקוביץ" subtitle="17:15 · פירסינג הליקס · מאיה ברק" trailing={<StatusBadge size="sm" tone="info">נקבע</StatusBadge>} onClick={() => {}} />
                            </List>
                        </Card>
                        <Card>
                            <CardHeader title="כרטיס לקוח" action={
                                <Menu>
                                    <MenuTrigger asChild><IconButton label="עוד פעולות" size="icon-sm"><MoreVertical aria-hidden /></IconButton></MenuTrigger>
                                    <MenuContent>
                                        <MenuItem icon={CalendarPlus}>תור חדש</MenuItem>
                                        <MenuItem icon={MessageCircle}>וואטסאפ</MenuItem>
                                        <MenuItem icon={Pencil}>עריכה</MenuItem>
                                        <MenuSeparator />
                                        <MenuItem icon={Trash2} danger>מחיקת הלקוח</MenuItem>
                                    </MenuContent>
                                </Menu>
                            } />
                            <CardContent className="grid gap-4">
                                <div className="flex items-center gap-3"><Avatar name="יעל פרנקו" size="lg" />
                                    <div className="min-w-0"><div className="text-heading font-bold">יעל פרנקו</div><div className="text-small text-ink-muted" dir="ltr">050-000-0001</div></div></div>
                                <div className="grid grid-cols-3 gap-2">
                                    {[["נקודות", "40"], ["ביקורים", "6"], ["שילמה", "₪4,200"]].map(([k, v]) => (
                                        <Card key={k} variant="muted" className="p-3"><div className="text-caption text-ink-muted">{k}</div><div className="text-heading font-extrabold tabular-nums">{v}</div></Card>
                                    ))}
                                </div>
                                <div className="flex flex-wrap gap-1.5"><Badge tone="brand">חברת מועדון</Badge><Badge>קעקוע</Badge><StatusBadge tone="warning" size="sm">יום הולדת החודש</StatusBadge></div>
                            </CardContent>
                            <CardFooter><Button variant="secondary" size="sm"><MessageCircle aria-hidden />וואטסאפ</Button><Button variant="secondary" size="sm"><CalendarPlus aria-hidden />תור חדש</Button></CardFooter>
                        </Card>
                    </div>
                </Section>

                <Section title="טבלה" description="בטבלה רחבה — עמודות; במקום צר (טלפון) — אותן שורות כרשימה. אף פעם לא טבלה מכווצת או גלילה הצידה.">
                    <Card><CardHeader title="תשלומים אחרונים" action={<Button variant="link" size="sm">לכל התשלומים</Button>} />
                        <DataTable columns={COLUMNS} rows={PAYMENTS} rowKey={r => r.id} caption="תשלומים אחרונים" /></Card>
                </Section>

                <Block id="tabs" title="לשוניות" note="קו — חלקים של מסך אחד. מתג — מעבר בין תצוגות של אותו דבר.">
                    <Tabs defaultValue="details">
                        <TabsList label="כרטיס לקוח"><TabsTrigger value="details">פרטים</TabsTrigger><TabsTrigger value="appts">תורים</TabsTrigger><TabsTrigger value="pay">תשלומים</TabsTrigger><TabsTrigger value="club">מועדון</TabsTrigger></TabsList>
                        <TabsContent value="details" className="pt-3 text-small text-ink-muted">תוכן הלשונית „פרטים”.</TabsContent>
                        <TabsContent value="appts" className="pt-3 text-small text-ink-muted">תוכן הלשונית „תורים”.</TabsContent>
                        <TabsContent value="pay" className="pt-3 text-small text-ink-muted">תוכן הלשונית „תשלומים”.</TabsContent>
                        <TabsContent value="club" className="pt-3 text-small text-ink-muted">תוכן הלשונית „מועדון”.</TabsContent>
                    </Tabs>
                    <Tabs defaultValue="week"><TabsList variant="segment" label="תצוגת יומן"><TabsTrigger value="day">יום</TabsTrigger><TabsTrigger value="week">שבוע</TabsTrigger><TabsTrigger value="month">חודש</TabsTrigger></TabsList></Tabs>
                </Block>

                <Block id="windows" title="חלונות ומגירה" note="במחשב — חלון באמצע; בטלפון — גיליון מלמטה. מגירה מהצד לפרטים ליד רשימה. הפעולה הראשית תמיד למטה.">
                    <div className="flex flex-wrap gap-2">
                        <Modal>
                            <ModalTrigger asChild><Button><CalendarPlus aria-hidden />קביעת תור חדש</Button></ModalTrigger>
                            <ModalContent title="קביעת תור חדש" footer={<><Button>שמור וקבע תור</Button><ModalClose asChild><Button variant="ghost">ביטול</Button></ModalClose></>}>
                                <div className="grid gap-4">
                                    <div className="grid gap-3 sm:grid-cols-3">
                                        <Field label="תאריך"><Input readOnly value="יום חמישי, 17 בדצמבר" /></Field>
                                        <Field label="שעת התחלה"><Input readOnly value="11:00" dir="ltr" className="text-page-start" /></Field>
                                        <Field label="שעת סיום"><Input readOnly value="12:00" dir="ltr" className="text-page-start" /></Field>
                                    </div>
                                    <Field label="לקוח" required><Input defaultValue="נועה שגב" /></Field>
                                    <Field label="איש צוות"><Select defaultValue="1"><option value="1">דנה כהן</option><option value="2">רון לוי</option></Select></Field>
                                </div>
                            </ModalContent>
                        </Modal>
                        <Modal>
                            <ModalTrigger asChild><Button variant="secondary">פרטי תשלום (מגירה)</Button></ModalTrigger>
                            <ModalContent side="end" title="פרטי תשלום" description="שקד אלמוג · 15.12">
                                <List><ListRow title="סכום" trailing={<span className="font-bold tabular-nums">₪800</span>} /><ListRow title="אמצעי" trailing="אשראי" /><ListRow title="מצב" trailing={<StatusBadge size="sm" tone="success">שולם</StatusBadge>} /></List>
                            </ModalContent>
                        </Modal>
                    </div>
                </Block>

                <Block id="alerts" title="התראות בתוך עמוד" note="מה שצריך לדעת או לעשות — בתוך העמוד. הודעה חולפת קצרה היא הודעה צפה (toast) — תעבור לאותה שפה בשלב 2.">
                    <div className="grid gap-2">
                        <Alert tone="info" title="תזכורת">ההודעה ללקוח תצא מחר ב-08:00.</Alert>
                        <Alert tone="success" title="נשמר">התור נקבע ונשלח אישור ללקוח.</Alert>
                        <Alert tone="warning" title="2 מקדמות ממתינות" action={<Button size="sm" variant="secondary">טפל עכשיו</Button>}>אלכסנדר ותמר עוד לא שילמו מקדמה לתור של מחר.</Alert>
                        <Alert tone="danger" title="ההודעה לא נשלחה">החיבור לוואטסאפ לא ענה. ננסה שוב בעוד 2 דקות.</Alert>
                    </div>
                </Block>

                <Section title="טעינה, ריק ושגיאה" description="לכל רשימה ומסך שלושה מצבים, אותו מראה בכל המערכת.">
                    <div className="grid gap-3 md:grid-cols-3">
                        <Card><Loading /><div className="grid gap-2 px-4 pb-4"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-3/4" /></div></Card>
                        <Card><EmptyState icon={CalendarDays} title="אין תורים ביום הזה" action={<Button size="sm"><Plus aria-hidden />תור חדש</Button>}>אפשר לקבוע תור או להציע את היום ללקוחות ברשימת ההמתנה.</EmptyState></Card>
                        <Card><ErrorState action={<Button size="sm" variant="secondary">לנסות שוב</Button>}>אין חיבור לשרת כרגע. הנתונים שלך לא נפגעו.</ErrorState></Card>
                    </div>
                </Section>

                <Section title="ניווט" description="תפריט צד במחשב, סרגל תחתון בטלפון — אותם יעדים, מקור אחד (יחובר בשלב 2).">
                    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
                        <Card className="p-2"><nav aria-label="תפריט ראשי — דוגמה" className="grid gap-0.5">
                            <NavItem href="#nav" icon={LayoutGrid} label="לוח בקרה" active />
                            <NavItem href="#nav" icon={CalendarDays} label="יומן תורים" />
                            <NavItem href="#nav" icon={ShoppingCart} label="קופה" />
                            <NavItem href="#nav" icon={Users} label="לקוחות" badge={<Badge size="sm" tone="brand">3</Badge>} />
                            <NavItem href="#nav" icon={UserRound} label="צוות" />
                        </nav></Card>
                        <div className="grid content-end">
                            <Card className="overflow-hidden"><nav aria-label="סרגל תחתון — דוגמה" className="flex">
                                <TabBarItem href="#nav" icon={LayoutGrid} label="לוח בקרה" active />
                                <TabBarItem href="#nav" icon={CalendarDays} label="יומן" />
                                <TabBarItem href="#nav" icon={ShoppingCart} label="קופה" />
                                <TabBarItem href="#nav" icon={Users} label="לקוחות" />
                                <TabBarItem href="#nav" icon={MoreVertical} label="עוד" />
                            </nav></Card>
                        </div>
                    </div>
                </Section>

                <Section title="תבנית עמוד" description="כל עמוד במערכת בנוי כך: כותרת עם פעולות, סרגל כלים, ותוכן באזורים.">
                    <Card variant="muted" className="grid gap-4 p-4 sm:p-6">
                        <PageHeader title="לקוחות" subtitle="12 לקוחות · 6 חברי מועדון" back={{ href: "#page", label: "ניהול העסק" }}
                            actions={<><Button variant="secondary">ייצוא</Button><Button><Plus aria-hidden />לקוח חדש</Button></>} />
                        <Toolbar><SearchField value={q} onChange={setQ} label="חיפוש לקוח" placeholder="חיפוש לפי שם או טלפון" className="min-w-0 flex-[1_1_16rem]" />
                            <Tabs defaultValue="all"><TabsList variant="segment" label="סינון"><TabsTrigger value="all">כולם</TabsTrigger><TabsTrigger value="club">מועדון</TabsTrigger></TabsList></Tabs></Toolbar>
                        <Card><List label="לקוחות">
                            <ListRow leading={<Avatar name="יעל פרנקו" />} title="יעל פרנקו" subtitle="050-000-0001 · ביקור אחרון 10.12" trailing={<Badge size="sm" tone="brand">מועדון</Badge>} onClick={() => {}} />
                            <ListRow leading={<Avatar name="נועה שגב" />} title="נועה שגב" subtitle="050-000-0002 · ביקור אחרון 04.12" onClick={() => {}} />
                        </List></Card>
                    </Card>
                </Section>
            </div>
        </div>
    );
}
