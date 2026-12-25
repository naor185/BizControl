"use client";
import { useState, useEffect, useCallback } from "react";
import { ClipboardList, Clock, ConciergeBell, CreditCard, Globe, HeartPulse, Pencil, Plus, Save, Trash2, X, Zap } from "lucide-react";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import { apiFetch } from "@/lib/api";
import { durationText } from "@/lib/format";
import ServiceIconField from "@/components/serviceIcons/ServiceIconField";
import { IconGlyph, IconTile } from "@/components/serviceIcons/ServiceIcon";
import { resolveCategoryIcon, serviceIconKey, type IconKey, type IconMode } from "@/lib/serviceIcons/resolve";
import { useTerms } from "@/lib/useTerms";
import { toast } from "@/lib/toast";

import { intl, tx } from "@/lib/i18n";
// The business's services — name, length, price (optional), color in the calendar, deposit, who gives it. In the
// look of the rest of the system: white cards on the background the superadmin chose (the owner, 2026-10-19 — it had
// its own fixed dark purple look). data-tour="service-new" / "service-form": ויקי's guide (lib/tours) and its video.

interface Service {
    id: string;
    name: string;
    description?: string;
    duration_minutes: number;
    duration_varies?: boolean;          // a length that changes from client to client (the owner, 2026-12-03)
    price_cents: number;
    price_ils: number;
    color: string;
    category?: string;
    is_active: boolean;
    requires_consultation: boolean;
    is_bookable_online: boolean;
    sort_order: number;
    requires_deposit: boolean;
    deposit_amount_cents: number;
    deposit_amount_ils: number;
    send_aftercare: boolean;
    aftercare_message?: string | null;   // this service's own care instructions; empty = the business's
    staff_ids: string[];
    icon_mode?: IconMode;               // auto (picked from the name) / custom (the owner's) / none — lib/serviceIcons
    icon_key?: string | null;
}

interface CareTemplate { key: string; label: string; text: string; }

interface StaffMember { id: string; display_name: string; role: string; }

const COLORS = ["#7c3aed","#4f46e5","#0ea5e9","#10b981","#f59e0b","#ef4444","#ec4899","#8b5cf6","#14b8a6","#f97316"];

const DURATION_OPTIONS = [15,20,30,45,60,75,90,120,150,180,240,300,360];

function fmt(n: number) { return n.toLocaleString(intl(), { minimumFractionDigits: 0 }); }
const durLabel = durationText;   // lib/format — the appointment window shows lengths the same way

const LABEL = "block text-xs font-semibold text-ink-muted mb-1.5";
const INPUT = "w-full rounded-control border border-line bg-white px-3 py-2.5 text-sm text-ink focus:border-brand-text focus:outline-none focus:ring-2 focus:ring-brand/25";

type Flag = "is_active" | "is_bookable_online" | "requires_consultation";

function ServiceModal({
    service, staff, categories, nextOrder, onClose, onSaved,
}: { service?: Service; staff: StaffMember[]; categories: string[]; nextOrder: number; onClose: () => void; onSaved: () => void }) {
    const terms = useTerms();   // the example comes from the business's field, not "קעקוע קטן"
    const isEdit = !!service;
    const [form, setForm] = useState({
        name: service?.name || "",
        description: service?.description || "",
        duration_minutes: service?.duration_minutes || 60,
        // a new service has no set length until one is chosen — not something one must fill in (the owner, 2026-12-18)
        duration_varies: service ? !!service.duration_varies : true,
        sort_order: service?.sort_order ?? nextOrder,
        price_cents: service?.price_cents || 0,
        color: service?.color || "#7c3aed",
        category: service?.category || "",
        is_active: service?.is_active ?? true,
        requires_consultation: service?.requires_consultation ?? false,
        is_bookable_online: service?.is_bookable_online ?? false,
        requires_deposit: service?.requires_deposit ?? false,
        deposit_amount_cents: service?.deposit_amount_cents ?? 0,
        send_aftercare: service?.send_aftercare ?? false,
        aftercare_message: service?.aftercare_message || "",
        staff_ids: service?.staff_ids || [],
        icon_mode: (service?.icon_mode ?? "auto") as IconMode,
        icon_key: service?.icon_key ?? null as string | null,
    });
    const [saving, setSaving] = useState(false);
    // ready care instructions (piercing, tattoo) for this service's own text — the owner, 2026-10-27
    const [templates, setTemplates] = useState<CareTemplate[]>([]);
    useEffect(() => {
        apiFetch<CareTemplate[]>("/api/services/aftercare-templates").then(setTemplates).catch(() => { /* no buttons */ });
    }, []);

    const set = (k: string, v: unknown) => setForm(f => ({ ...f, [k]: v }));

    const loadTemplate = (t: CareTemplate) => {
        const now = form.aftercare_message.trim();
        if (now && now !== t.text.trim() && !confirm(tx("להחליף את הטקסט שכתוב בתבנית?"))) return;
        setForm(f => ({ ...f, send_aftercare: true, aftercare_message: t.text }));   // a template = send it
    };

    const save = async () => {
        if (!form.name.trim()) { toast.error(tx("שם שירות חובה")); return; }
        setSaving(true);
        try {
            const body = { ...form };
            if (isEdit) {
                await apiFetch(`/api/services/${service!.id}`, { method: "PUT", body: JSON.stringify(body) });
            } else {
                await apiFetch("/api/services", { method: "POST", body: JSON.stringify(body) });
            }
            onSaved();
            onClose();
        } catch (e) { toast.error(e instanceof Error ? e.message : tx("השמירה נכשלה")); }
        finally { setSaving(false); }
    };

    const toggleStaff = (id: string) =>
        set("staff_ids", form.staff_ids.includes(id)
            ? form.staff_ids.filter(x => x !== id)
            : [...form.staff_ids, id]);

    const flags: { key: Flag; label: string }[] = [
        { key: "is_active", label: tx("פעיל") },
        { key: "is_bookable_online", label: tx("ניתן לקביעה אונליין") },
        { key: "requires_consultation", label: tx("דורש ייעוץ קודם") },
    ];

    return (
        // z 1000: the guide (ויקי) stays above it
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4">
            <div data-tour="service-form" role="dialog" aria-labelledby="service-form-title"
                className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-dialog bg-white shadow-overlay border border-line p-6">
                <div className="flex items-center justify-between mb-5">
                    <h2 id="service-form-title" className="text-lg font-bold text-ink">{isEdit ? tx("עריכת שירות") : tx("שירות חדש")}</h2>
                    <button type="button" onClick={onClose} aria-label={tx("סגירה")}
                        className="w-9 h-9 flex items-center justify-center rounded-full text-ink-subtle hover:bg-line/70">
                        <X className="w-5 h-5" aria-hidden />
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div className="col-span-2">
                        <label className={LABEL}>{tx("שם השירות *")}</label>
                        <input value={form.name} onChange={e => set("name", e.target.value)} className={INPUT}
                            placeholder={terms.example_service ? tx("לדוגמה: {0}", { 0: terms.example_service }) : tx("שם השירות")} />
                    </div>

                    {/* the icon — picked by itself from the name and the category as they're typed (the owner, 2026-12-18) */}
                    <div className="col-span-2">
                        <ServiceIconField name={form.name} category={form.category} businessType={terms.business_type}
                            mode={form.icon_mode} iconKey={form.icon_key} showIcons={terms.show_service_icons !== false}
                            onChange={(mode, key) => setForm(f => ({ ...f, icon_mode: mode, icon_key: key }))} />
                    </div>

                    <div>
                        <label className={LABEL}>{tx("משך זמן")}</label>
                        {/* "משתנה" — each appointment its own length (the owner, 2026-12-03): clients see "משך משתנה", and an
                            online booking still keeps the length chosen before it (the calendar's own appointments take
                            the time picked there anyway) */}
                        <select value={form.duration_varies ? "varies" : form.duration_minutes} className={INPUT}
                            onChange={e => e.target.value === "varies"
                                ? set("duration_varies", true)
                                : setForm(f => ({ ...f, duration_varies: false, duration_minutes: Number(e.target.value) }))}>
                            <option value="varies">{tx("ללא משך קבוע")}</option>
                            {DURATION_OPTIONS.map(d => <option key={d} value={d}>{durLabel(d)}</option>)}
                        </select>
                    </div>

                    <div>
                        <label className={LABEL}>{tx("מחיר (₪) ")}<span className="font-normal text-ink-subtle">{tx("— לא חובה")}</span></label>
                        {/* not required (owner, 2026-10-16: "the price changes from service to service — not locked"): empty
                            means "משתנה" — clients see no price, and the amount is written in the payment */}
                        <input type="number" inputMode="decimal" min={0} step={10} placeholder={tx("משתנה")}
                            value={form.price_cents ? form.price_cents / 100 : ""}
                            onChange={e => set("price_cents", Math.round(parseFloat(e.target.value || "0") * 100))}
                            className={INPUT} />
                    </div>
                    <p className="col-span-2 -mt-2 text-xs text-ink-muted">
                        {tx("המחיר משתנה מלקוח ללקוח? השאירו ריק — הלקוחות לא יראו מחיר, ואת הסכום רושמים בתשלום.")}
                        {form.duration_varies && <> {tx("משך משתנה: הלקוחות יראו \"משך משתנה\", ובקביעת תור אונליין נשמרים ביומן {0}. ביומן עצמו קובעים את הזמן בכל תור.", { 0: durLabel(form.duration_minutes) })}</>}
                    </p>

                    <div>
                        <label className={LABEL}>{tx("קטגוריה ")}<span className="font-normal text-ink-subtle">{tx("— לא חובה")}</span></label>
                        {/* a heading in the services list — services with the same one are listed together (the owner
                            asked what "לדוגמה: צבע" means, 2026-12-03) */}
                        <div className="relative">
                            {/* the category's own icon, as it's typed */}
                            {form.category.trim() && terms.show_service_icons !== false && (
                                <IconGlyph iconKey={resolveCategoryIcon(form.category, terms.business_type)}
                                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-brand-text" />
                            )}
                            <input value={form.category} onChange={e => set("category", e.target.value)}
                                className={`${INPUT} ${form.category.trim() && terms.show_service_icons !== false ? "ps-9" : ""}`}
                                list="service-categories" placeholder={tx("שם של קבוצה")} />
                        </div>
                        <datalist id="service-categories">{categories.map(c => <option key={c} value={c} />)}</datalist>
                        <p className="mt-1 text-xs text-ink-muted">{tx("שירותים עם אותה קטגוריה מופיעים יחד — ברשימה ובקביעת תור.")}</p>
                        {/* the order — of the services and so of the categories, here and in the appointment window */}
                        <label className={`${LABEL} mt-3`} htmlFor="service-order">{tx("מיקום ברשימה")}</label>
                        <input id="service-order" type="number" inputMode="numeric" min={0} value={form.sort_order}
                            onChange={e => set("sort_order", Math.max(0, Math.round(Number(e.target.value) || 0)))} className={`${INPUT} max-w-[7rem] tabular-nums`} />
                        <p className="mt-1 text-xs text-ink-muted">{tx("מספר קטן מופיע קודם — גם סדר הקטגוריות בקביעת תור.")}</p>
                    </div>

                    <div>
                        <span className={LABEL}>{tx("צבע ביומן")}</span>
                        <div className="flex flex-wrap gap-2 pt-1">
                            {COLORS.map(c => (
                                <button key={c} type="button" onClick={() => set("color", c)} aria-label={tx("צבע {0}", { 0: c })} aria-pressed={form.color === c}
                                    className={`w-7 h-7 rounded-full transition ${form.color === c ? "ring-2 ring-offset-2 ring-ink-subtle" : ""}`}
                                    style={{ background: c }} />
                            ))}
                        </div>
                    </div>

                    <div className="col-span-2">
                        <label className={LABEL}>{tx("תיאור (אופציונלי)")}</label>
                        <textarea value={form.description} onChange={e => set("description", e.target.value)}
                            className={`${INPUT} min-h-[70px] resize-y`} placeholder={tx("תיאור קצר של השירות...")} />
                    </div>

                    <div className="col-span-2 flex flex-wrap gap-x-5 gap-y-2">
                        {flags.map(({ key, label }) => (
                            <label key={key} className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                                <input type="checkbox" checked={form[key]} onChange={e => set(key, e.target.checked)} className="w-4 h-4 accent-sky-600" />
                                {label}
                            </label>
                        ))}
                    </div>

                    {/* Care instructions — a card of its own, the ready templates always in sight (the owner, 2026-10-27:
                        behind the switch nobody found the piercing template) */}
                    <div className="col-span-2 rounded-card border border-line bg-surface-muted p-4">
                        <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                            <input type="checkbox" checked={form.send_aftercare} onChange={e => set("send_aftercare", e.target.checked)} className="w-4 h-4 accent-sky-600" />
                            <HeartPulse className="w-4 h-4 text-ink-muted" aria-hidden /> {tx("שלח הוראות טיפול אחרי סיום")}
                        </label>
                        {templates.length > 0 && (
                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-ink-muted">{tx("הוספת תבנית מוכנה:")}</span>
                                {templates.map(t => (
                                    <button key={t.key} type="button" onClick={() => loadTemplate(t)}
                                        className="inline-flex items-center gap-1 min-h-8 px-3 rounded-full border border-line bg-white text-xs font-semibold text-ink hover:border-brand/25 hover:text-brand-text">
                                        <Plus className="w-3.5 h-3.5" aria-hidden /> {tx("הוראות טיפול — {0}", { 0: tx(t.label) })}
                                    </button>
                                ))}
                            </div>
                        )}
                        {form.send_aftercare && (
                            <div className="mt-3">
                                <label htmlFor="service-aftercare" className={LABEL}>{tx("הוראות טיפול לשירות הזה")}</label>
                                <textarea id="service-aftercare" value={form.aftercare_message} onChange={e => set("aftercare_message", e.target.value)}
                                    className={`${INPUT} min-h-[160px] resize-y`} dir="auto"
                                    placeholder={tx("ריק — נשלחות ההוראות הכלליות של העסק (תבניות הודעות ← הוראות אחרי הטיפול)")} />
                                <p className="mt-1.5 text-xs text-ink-muted">{tx("נשלח ללקוח אחרי שהתור הסתיים, במקום ההוראות הכלליות. {client_name} — שם הלקוח.")}</p>
                            </div>
                        )}
                    </div>

                    {/* Deposit — was previously only configurable in a separate,
                        disconnected "treatment types" settings section that had
                        no relation to the actual service being booked. */}
                    <div className="col-span-2 rounded-card border border-line bg-surface-muted p-4">
                        <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                            <input type="checkbox" checked={form.requires_deposit} onChange={e => set("requires_deposit", e.target.checked)} className="w-4 h-4 accent-sky-600" />
                            <CreditCard className="w-4 h-4 text-ink-muted" aria-hidden /> {tx("דורש מקדמה לקביעת תור")}
                        </label>
                        {form.requires_deposit && (
                            <div className="mt-3 max-w-[200px]">
                                <label className={LABEL}>{tx("סכום המקדמה (₪)")}</label>
                                <input type="number" inputMode="decimal" min={0} step={10} placeholder="0"
                                    value={form.deposit_amount_cents ? form.deposit_amount_cents / 100 : ""}
                                    onChange={e => set("deposit_amount_cents", Math.round(parseFloat(e.target.value || "0") * 100))}
                                    className={INPUT} />
                            </div>
                        )}
                    </div>

                    {staff.length > 0 && (
                        <div className="col-span-2">
                            <span className={LABEL}>{tx("עובדים שמבצעים שירות זה")}</span>
                            <div className="flex flex-wrap gap-2">
                                {staff.map(m => {
                                    const on = form.staff_ids.includes(m.id);
                                    return (
                                        <button key={m.id} type="button" onClick={() => toggleStaff(m.id)} aria-pressed={on}
                                            className={`min-h-9 px-3 rounded-full border text-sm transition ${on ? "border-brand/25 bg-brand-soft text-brand-text font-semibold" : "border-line text-ink-muted hover:border-line-strong"}`}>
                                            {m.display_name || tx("ללא שם")}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                <div className="flex justify-end gap-3 mt-6">
                    <button type="button" onClick={onClose} className="min-h-11 px-4 rounded-control border border-line text-sm font-semibold text-ink hover:bg-surface-muted">{tx("ביטול")}</button>
                    <button type="button" onClick={save} disabled={saving}
                        className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold disabled:opacity-60">
                        {isEdit ? <Save className="w-4 h-4" aria-hidden /> : <Plus className="w-4 h-4" aria-hidden />}
                        {saving ? tx("שומר...") : isEdit ? tx("שמור שינויים") : tx("צור שירות")}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function ServicesPage() {
    const terms = useTerms();       // the business's field (the icons) and whether it shows icons
    const showIcons = terms.show_service_icons !== false;
    const iconOf = (s: Service): IconKey | null => showIcons ? serviceIconKey(s, terms.business_type) : null;
    const [services, setServices] = useState<Service[]>([]);
    const [staff, setStaff] = useState<StaffMember[]>([]);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState<"new" | Service | null>(null);
    const [seeding, setSeeding] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const svcs = await apiFetch<Service[]>("/api/services?active_only=false");
            setServices(svcs);
        } catch (e) { toast.error(e instanceof Error ? e.message : tx("שגיאה בטעינת השירותים")); }
        try {
            const staffData = await apiFetch<StaffMember[]>("/api/users/artists");
            setStaff(staffData);
        } catch { /* no team list — the form just doesn't offer it */ }
        setLoading(false);
    }, []);

    useEffect(() => { load(); }, [load]);

    const deleteService = async (id: string) => {
        if (!confirm(tx("למחוק שירות זה?"))) return;
        await apiFetch(`/api/services/${id}`, { method: "DELETE" });
        load();
    };

    const seedFromTemplate = async () => {
        if (!confirm(tx("לטעון שירותי ברירת מחדל לפי סוג העסק?"))) return;
        setSeeding(true);
        try {
            const res = await apiFetch<{ created: string[] }>("/api/services/seed-from-template", { method: "POST" });
            toast.success(tx("נוצרו {0} שירותים", { 0: res.created.length }));
            load();
        } catch (e) { toast.error(e instanceof Error ? e.message : tx("הטעינה נכשלה")); }
        finally { setSeeding(false); }
    };

    const grouped = services.reduce((acc, s) => {
        const cat = s.category || tx("כללי");
        (acc[cat] = acc[cat] || []).push(s);
        return acc;
    }, {} as Record<string, Service[]>);

    return (
        <RequireAuth>
            <AppShell title={tx("שירותים")}>
                <div className="p-4 md:p-8 space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <h1 className="flex items-center gap-2 text-2xl font-black text-ink">
                                <ConciergeBell className="w-6 h-6 text-brand-text" aria-hidden /> {tx("קטלוג שירותים")}
                            </h1>
                            <p className="text-sm text-ink-muted mt-1">{tx("הגדר שירותים, משכי זמן ומחירים לעסק שלך")}</p>
                        </div>
                        <div className="flex gap-2">
                            {services.length === 0 && (
                                <button type="button" onClick={seedFromTemplate} disabled={seeding}
                                    className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-control border border-success/25 bg-white text-success text-sm font-semibold hover:bg-success-soft disabled:opacity-60">
                                    <Zap className="w-4 h-4" aria-hidden /> {seeding ? tx("טוען...") : tx("טען ברירות מחדל")}
                                </button>
                            )}
                            <button type="button" data-tour="service-new" onClick={() => setModal("new")}
                                className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold shadow-raised">
                                <Plus className="w-4 h-4" aria-hidden /> {tx("שירות חדש")}
                            </button>
                        </div>
                    </div>

                    {loading ? (
                        <p className="py-16 text-center text-ink-muted">{tx("טוען...")}</p>
                    ) : services.length === 0 ? (
                        <div className="rounded-dialog border border-line/70 bg-white p-10 text-center shadow-raised">
                            <ConciergeBell className="w-12 h-12 mx-auto text-ink-subtle" aria-hidden />
                            <p className="mt-3 font-semibold text-ink">{tx("אין שירותים עדיין")}</p>
                            <p className="mt-1 text-sm text-ink-muted">{tx("לחץ \"טען ברירות מחדל\" לטעינה מהירה לפי סוג העסק, או צור שירות ידנית")}</p>
                        </div>
                    ) : (
                        Object.entries(grouped).map(([cat, svcs]) => (
                            <section key={cat}>
                                <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
                                    {showIcons && <IconGlyph iconKey={resolveCategoryIcon(svcs[0]?.category ?? "", terms.business_type, svcs.map(iconOf))} className="size-4 text-brand-text" />}
                                    {cat}
                                </h2>
                                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                    {svcs.sort((a, b) => a.sort_order - b.sort_order).map(svc => (
                                        <div key={svc.id} className={`rounded-card border border-line/70 bg-white p-4 shadow-raised ${svc.is_active ? "" : "opacity-60"}`}
                                            style={{ borderInlineStartWidth: 4, borderInlineStartColor: svc.color }}>
                                            <div className="flex items-center gap-2">
                                                {(() => { const k = iconOf(svc); return k ? <IconTile iconKey={k} size="sm" /> : null; })()}
                                                <span className="flex-1 min-w-0 truncate font-bold text-ink">{svc.name}</span>
                                                {!svc.is_active && <span className="rounded-control bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">{tx("כבוי")}</span>}
                                            </div>
                                            <div className="mt-2 flex items-center gap-4 text-sm text-ink-muted">
                                                <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden /> {svc.duration_varies ? tx("ללא משך קבוע") : durLabel(svc.duration_minutes)}</span>
                                                <span className="font-semibold">{svc.price_cents > 0 ? `₪${fmt(svc.price_ils)}` : tx("מחיר משתנה")}</span>
                                            </div>
                                            {svc.description && <p className="mt-2 text-xs text-ink-muted">{svc.description}</p>}
                                            <div className="mt-3 flex flex-wrap gap-1.5">
                                                {svc.is_bookable_online && <span className="inline-flex items-center gap-1 rounded-control bg-success-soft px-2 py-0.5 text-xs text-success"><Globe className="w-3 h-3" aria-hidden />{tx(" אונליין")}</span>}
                                                {svc.requires_consultation && <span className="inline-flex items-center gap-1 rounded-control bg-warning-soft px-2 py-0.5 text-xs text-warning"><ClipboardList className="w-3 h-3" aria-hidden />{tx(" ייעוץ")}</span>}
                                                {svc.requires_deposit && <span className="inline-flex items-center gap-1 rounded-control bg-brand-soft px-2 py-0.5 text-xs text-brand-text"><CreditCard className="w-3 h-3" aria-hidden />{tx(" מקדמה ₪")}{fmt(svc.deposit_amount_ils)}</span>}
                                                {svc.send_aftercare && <span className="inline-flex items-center gap-1 rounded-control bg-brand-soft px-2 py-0.5 text-xs text-brand-text"><HeartPulse className="w-3 h-3" aria-hidden />{tx(" טיפול-אחרי")}</span>}
                                            </div>
                                            <div className="mt-3 flex justify-end gap-2">
                                                <button type="button" onClick={() => setModal(svc)}
                                                    className="inline-flex items-center gap-1 min-h-9 px-3 rounded-control bg-surface-muted text-sm font-semibold text-ink hover:bg-line">
                                                    <Pencil className="w-3.5 h-3.5" aria-hidden /> {tx("עריכה")}
                                                </button>
                                                <button type="button" onClick={() => deleteService(svc.id)} aria-label={tx("מחיקת {0}", { 0: svc.name })}
                                                    className="inline-flex items-center justify-center min-h-9 w-9 rounded-control bg-danger-soft text-danger hover:bg-danger/15">
                                                    <Trash2 className="w-4 h-4" aria-hidden />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </section>
                        ))
                    )}

                    {modal && (
                        <ServiceModal
                            service={modal === "new" ? undefined : modal}
                            staff={staff}
                            categories={[...new Set(services.map(s => s.category).filter((c): c is string => !!c))]}
                            nextOrder={services.reduce((m, s) => Math.max(m, s.sort_order || 0), 0) + 1}
                            onClose={() => setModal(null)}
                            onSaved={load}
                        />
                    )}
                </div>
            </AppShell>
        </RequireAuth>
    );
}
