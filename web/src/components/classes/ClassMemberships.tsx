"use client";

import { cn } from "@/lib/utils";
import PickerBox from "@/components/ui/picker-box";
import { useCallback, useEffect, useState } from "react";
import { Plus, Loader2, RefreshCw, PencilLine, X } from "lucide-react";
import BottomSheet from "@/components/ui/bottom-sheet";
import ClientSearch, { type FoundClient } from "@/components/classes/ClientSearch";
import MembershipTypes, { describeType } from "@/components/classes/MembershipTypes";
import PayForm from "@/components/classes/PayForm";
import MembershipChanges, { freezeLine } from "@/components/classes/MembershipChanges";
import { MembershipMembers, SellMembers } from "@/components/classes/FamilyMembers";
import FreezeRequests from "@/components/classes/FreezeRequests";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { Terms } from "@/lib/useTerms";
import {
    type Fee, type MembershipDetail, type MembershipRow, type MembershipType,
    STATUS_LABEL, fullDate, ilDate, ilTime, methodLabel, shekels,
} from "@/lib/classes";

import { tx } from "@/lib/i18n";
// Memberships: who has what (balance, dates, status), selling one, a membership's entry log, a manual
// correction, renewal, the freeze requests clients sent from BizFind — and the membership types, and the
// open fees the owner's rules recorded.

type Section = "memberships" | "types" | "fees";
const STATUS_CLS: Record<string, string> = {
    active: "text-success bg-success-soft", ending: "text-warning bg-warning-soft", pending: "text-brand-text bg-brand-soft-strong",
    frozen: "text-brand-text bg-brand-soft-strong", expired: "text-ink-muted bg-surface-muted", canceled: "text-ink-muted bg-surface-muted",
};

export default function ClassMemberships({ terms, canSell, canChange, canConfigure }: {
    terms: Terms; canSell: boolean; canChange: boolean; canConfigure: boolean;
}) {
    const [section, setSection] = useState<Section>("memberships");
    const sections: { id: Section; label: string }[] = [
        { id: "memberships", label: tx("מנויים") }, { id: "types", label: tx("סוגי מנוי") }, { id: "fees", label: tx("חיובים פתוחים") },
    ];
    return (
        <div className="space-y-4">
            <div role="tablist" className="inline-flex rounded-control bg-white border border-line p-1">
                {sections.map(x => (
                    <button key={x.id} type="button" role="tab" aria-selected={section === x.id} onClick={() => setSection(x.id)}
                        className={`px-3 min-h-9 rounded-control text-sm font-medium ${section === x.id ? "bg-brand text-on-brand" : "text-ink-muted hover:text-ink"}`}>
                        {x.label}
                    </button>
                ))}
            </div>
            {section === "memberships" && <MembershipList terms={terms} canSell={canSell} canChange={canChange} />}
            {section === "types" && <MembershipTypes canConfigure={canConfigure} />}
            {section === "fees" && <Fees canWaive={canChange} canPay={canSell} />}
        </div>
    );
}

function Balance({ m }: { m: MembershipRow }) {
    if (m.kind === "punch" && m.balance) {
        const pct = m.balance.total ? Math.max(0, Math.min(100, (m.balance.available / m.balance.total) * 100)) : 0;
        return (
            <div className="w-28">
                <p className="text-xs text-ink tabular-nums">{tx("נותרו ")}{m.balance.available}{tx(" מתוך ")}{m.balance.total}</p>
                <div className="mt-1 h-1.5 rounded-full bg-surface-muted overflow-hidden"><div className="h-full bg-brand" style={{ width: `${pct}%` }} /></div>
            </div>
        );
    }
    return <p className="text-xs text-ink">{m.kind === "weekly" ? tx("{0} בשבוע", { 0: m.weekly_limit }) : tx("ללא הגבלה")}</p>;
}

function MembershipList({ terms, canSell, canChange }: { terms: Terms; canSell: boolean; canChange: boolean }) {
    const [all, setAll] = useState(false);
    const [rows, setRows] = useState<MembershipRow[] | null>(null);
    const [selling, setSelling] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);
    const load = useCallback(() => {
        apiFetch<MembershipRow[]>(`/api/classes/memberships?current_only=${!all}`).then(setRows).catch(() => setRows([]));
    }, [all]);
    useEffect(() => { load(); }, [load]);

    return (
        <div className="space-y-3">
            {canChange && <FreezeRequests onChanged={load} />}
            <div className="flex flex-wrap items-center gap-3">
                {canSell && (
                    <button type="button" onClick={() => setSelling(true)}
                        className="inline-flex items-center gap-2 min-h-11 px-4 rounded-control bg-brand hover:bg-brand-hover text-on-brand text-sm font-bold">
                        <Plus className="w-4 h-4" aria-hidden /> {tx("מכירת מנוי")}
                    </button>
                )}
                <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> {tx("גם מנויים שהסתיימו")}
                </label>
            </div>
            {rows === null ? <Loader2 className="w-6 h-6 text-brand-text animate-spin" aria-label={tx("טוען")} /> : rows.length === 0 ? (
                <p className="text-sm text-ink-muted bg-white border border-line rounded-card px-5 py-8 text-center">{tx("אין מנויים עדיין.")}</p>
            ) : (
                <ul className="bg-white rounded-card border border-line/70 divide-y divide-line">
                    {rows.map(m => (
                        <li key={m.id}>
                            <button type="button" onClick={() => setOpenId(m.id)} className="w-full text-start px-4 py-3 flex items-center gap-3 hover:bg-surface-muted">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-ink truncate">
                                        {m.client_name}{m.is_family && m.members.length > 1 ? ` + ${m.members.length - 1}` : ""}
                                    </p>
                                    <p className="text-xs text-ink-muted truncate">{freezeLine(m) ?? `${m.name} · ${m.ends_on ? tx("עד {0}", { 0: fullDate(m.ends_on) }) : tx("ללא תאריך סיום")}`}</p>
                                </div>
                                <Balance m={m} />
                                <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 shrink-0 ${STATUS_CLS[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {selling && <SellSheet terms={terms} onClose={() => setSelling(false)} onDone={() => { setSelling(false); load(); }} />}
            {openId && <MembershipSheet id={openId} terms={terms} canSell={canSell} canChange={canChange} onClose={() => setOpenId(null)} onChanged={load} />}
        </div>
    );
}

const field = "w-full min-h-11 rounded-control border border-line bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-text";
const label = "block text-xs font-semibold text-ink-muted";

function SellSheet({ terms, onClose, onDone }: { terms: Terms; onClose: () => void; onDone: () => void }) {
    const [types, setTypes] = useState<MembershipType[]>([]);
    const [who, setWho] = useState<FoundClient | null>(null);
    const [typeId, setTypeId] = useState("");
    const [start, setStart] = useState(() => new Date().toISOString().slice(0, 10));
    const [price, setPrice] = useState<number | "">("");
    const [notes, setNotes] = useState("");
    const [members, setMembers] = useState<FoundClient[]>([]);
    const [busy, setBusy] = useState(false);
    useEffect(() => { apiFetch<MembershipType[]>("/api/classes/membership-types").then(t => setTypes(t.filter(x => x.is_active))).catch(() => {}); }, []);
    const type = types.find(t => t.id === typeId);
    const family = !!type && type.max_members !== 1;
    // the price for everyone on it, by the owner's pricing (the server's table) — until the price is typed
    useEffect(() => {
        if (type) setPrice((type.family_prices[family ? members.length : 0] ?? type.price_cents) / 100);
    }, [type, family, members.length]);

    const sell = async () => {
        if (!who || !type) return;
        setBusy(true);
        try {
            await apiFetch("/api/classes/memberships", {
                method: "POST",
                body: JSON.stringify({ client_id: who.id, type_id: type.id, starts_on: start,
                    price_cents: price === "" ? null : Math.round(price * 100), notes: notes.trim() || null,
                    members: family ? members.map(c => c.id) : [] }),
            });
            toast.success(tx("{0} נמכר ל{1}", { 0: type.name, 1: who.full_name }));
            onDone();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("המכירה נכשלה"));
        } finally {
            setBusy(false);
        }
    };

    return (
        <BottomSheet open onClose={onClose} title={tx("מכירת מנוי")} className="sm:max-w-lg"
            footer={
                <button type="button" onClick={sell} disabled={busy || !who || !type}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-11 rounded-control bg-brand hover:bg-brand-hover disabled:opacity-40 text-on-brand text-sm font-bold">
                    {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                    {who && type ? tx("מכירה: {0} ל{1}", { 0: type.name, 1: who.full_name }) : tx("מכירה")}
                </button>
            }>
            <div className="px-5 py-4 space-y-4 overflow-y-auto min-h-0">
                {who ? (
                    <div className="flex items-center justify-between rounded-control border border-line px-3 min-h-11">
                        <span className="text-sm font-semibold text-ink">{who.full_name}</span>
                        <button type="button" onClick={() => setWho(null)} aria-label={tx("החלפת לקוח")} className="w-9 h-9 flex items-center justify-center text-ink-subtle">
                            <X className="w-4 h-4" aria-hidden />
                        </button>
                    </div>
                ) : <ClientSearch terms={terms} onPick={setWho} />}
                <fieldset>
                    <legend className={label}>{tx("סוג מנוי")}</legend>
                    {types.length === 0 ? <p className="text-sm text-ink-muted mt-1">{tx("אין סוגי מנוי למכירה — הוסף בלשונית \"סוגי מנוי\".")}</p> : (
                        <div className="mt-1 grid gap-2">
                            {types.map(t => (
                                <button key={t.id} type="button" role="radio" aria-checked={typeId === t.id}
                                    onClick={() => { setTypeId(t.id); setMembers([]); }}
                                    className={`text-start rounded-control border px-3 py-2 ${typeId === t.id ? "border-brand-text bg-brand-soft" : "border-line"}`}>
                                    <span className="block text-sm font-semibold text-ink">{t.name}</span>
                                    <span className="block text-xs text-ink-muted tabular-nums">{describeType(t)}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </fieldset>
                {family && type && <SellMembers type={type} holderId={who?.id ?? null} members={members} setMembers={setMembers} terms={terms} />}
                <div className="grid grid-cols-2 gap-3">
                    <label className={label}>{tx("מתחיל ב-")}
                        <PickerBox type="date" label={tx("תחילת המנוי")} value={start} onChange={v => setStart(v)} min={new Date().toISOString().slice(0, 10)} className={cn(`${field} mt-1`, "text-start")} />
                    </label>
                    <label className={label}>{tx("מחיר (₪)")}
                        <input type="number" min={0} value={price} onChange={e => setPrice(e.target.value === "" ? "" : Number(e.target.value))} className={`${field} mt-1 tabular-nums`} dir="ltr" />
                    </label>
                </div>
                <label className={label}>{tx("הערה")}
                    <input value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} className={`${field} mt-1`} />
                </label>
                <p className="text-xs text-ink-muted">{tx("התשלום עצמו נרשם בנפרד — המערכת לא גובה כסף.")}</p>
            </div>
        </BottomSheet>
    );
}

const ENTRY_TEXT = (e: MembershipDetail["entries"][number]) => {
    const cls = e.class_name && e.class_at ? ` — ${e.class_name} ${ilDate(e.class_at)}` : "";
    if (e.stage === "opening") return `${e.reason ?? tx("פתיחה")} (+${e.amount})`;
    if (e.stage === "reserve") return tx("כניסה שמורה{0}", { 0: cls });
    if (e.stage === "close") return `${e.outcome === "consume" ? tx("הכניסה נוצלה") : tx("הכניסה חזרה")}${cls}${e.reason ? ` · ${e.reason}` : ""}`;
    return tx("תיקון {0}{1}{2}{3}", { 0: e.amount > 0 ? "+" : "", 1: e.amount, 2: cls, 3: e.reason ? ` · ${e.reason}` : "" });
};

function MembershipSheet({ id, terms, canSell, canChange, onClose, onChanged }: {
    id: string; terms: Terms; canSell: boolean; canChange: boolean; onClose: () => void; onChanged: () => void;
}) {
    const [m, setM] = useState<MembershipDetail | null>(null);
    const [fixing, setFixing] = useState(false);
    const [paying, setPaying] = useState(false);
    const [delta, setDelta] = useState(1);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const reload = useCallback(() => { apiFetch<MembershipDetail>(`/api/classes/memberships/${id}`).then(setM).catch(() => {}); }, [id]);
    useEffect(() => { reload(); }, [reload]);

    const act = async (path: string, body: object, msg: string) => {
        setBusy(true);
        try {
            await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
            toast.success(msg);
            setFixing(false);
            setPaying(false);
            setReason("");
            reload();
            onChanged();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
        } finally {
            setBusy(false);
        }
    };

    return (
        <BottomSheet open onClose={onClose} title={m ? `${m.name} — ${m.client_name}` : tx("מנוי")} className="sm:max-w-lg">
            {!m ? <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 text-brand-text animate-spin" aria-label={tx("טוען")} /></div> : (
                <div className="px-5 py-4 space-y-4 overflow-y-auto min-h-0 text-sm">
                    <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                            <p className="text-ink">{m.kind_label} · <span dir="ltr">{fullDate(m.starts_on)} – {m.ends_on ? fullDate(m.ends_on) : "…"}</span>{m.ends_on ? "" : tx(" (ללא תאריך סיום)")}</p>
                            {m.price_cents > 0 && <p className="text-ink-muted tabular-nums">{tx("מחיר: ")}{shekels(m.price_cents)}</p>}
                            {m.notes && <p className="text-ink-muted">{m.notes}</p>}
                            {freezeLine(m) && <p className="text-brand-text">{freezeLine(m)}</p>}
                        </div>
                        <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${STATUS_CLS[m.status]}`}>{STATUS_LABEL[m.status]}</span>
                    </div>
                    {m.kind === "punch" && m.balance && (
                        <div className="grid grid-cols-3 gap-2 text-center">
                            {([[tx("זמינות"), m.balance.available], [tx("שמורות"), m.balance.reserved], [tx("נוצלו"), m.balance.consumed]] as const).map(([k, v]) => (
                                <div key={k} className="rounded-control bg-surface-muted py-2">
                                    <p className="text-lg font-bold text-ink tabular-nums">{v}</p>
                                    <p className="text-xs text-ink-muted">{k}</p>
                                </div>
                            ))}
                        </div>
                    )}
                    {m.is_family && (
                        <MembershipMembers m={m} terms={terms} canAdd={canSell} canRemove={canChange} busy={busy}
                            onAdd={clientId => act(`/api/classes/memberships/${m.id}/members`, { client_id: clientId }, tx("נוסף/ה למנוי"))}
                            onRemove={(clientId, name) => act(`/api/classes/memberships/${m.id}/members/${clientId}/remove`, {}, tx("{0} יצא/ה מהמנוי", { 0: name }))} />
                    )}
                    <div className="flex items-center justify-between gap-2 rounded-control bg-surface-muted px-3 py-2">
                        <p className="text-ink tabular-nums">
                            {tx("שולם")} {shekels(m.paid_cents)}{m.price_cents > 0 ? tx(" מתוך {0}", { 0: shekels(m.price_cents) }) : ""}
                            {m.price_cents > m.paid_cents && <span className="text-danger">{tx(" · נותר ")}{shekels(m.price_cents - m.paid_cents)}</span>}
                        </p>
                        {canSell && !paying && (
                            <button type="button" onClick={() => setPaying(true)}
                                className="min-h-9 px-3 rounded-control bg-success hover:bg-success/90 text-white text-xs font-bold">{tx("רישום תשלום")}</button>
                        )}
                    </div>
                    {paying && (
                        <PayForm defaultAmountCents={Math.max(0, m.price_cents - m.paid_cents)} busy={busy} onCancel={() => setPaying(false)} clientId={m.client_id}
                            onPay={p => act(`/api/classes/memberships/${m.id}/payments`, p, tx("התשלום נרשם"))} />
                    )}
                    {m.payments.length > 0 && (
                        <ul className="text-xs text-ink-muted space-y-0.5">
                            {m.payments.map(p => (
                                <li key={p.id} className="flex justify-between tabular-nums">
                                    <span>{shekels(p.amount_cents)} · {p.is_coupon ? tx("הנחת קופון") : methodLabel(p.method)}</span>
                                    <span dir="ltr">{ilDate(p.created_at)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {canSell && (
                            <button type="button" disabled={busy} onClick={() => act(`/api/classes/memberships/${m.id}/renew`, {}, tx("המנוי חודש — המנוי החדש מתחיל כשהנוכחי נגמר"))}
                                className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-control border border-line text-sm font-semibold text-ink hover:border-brand-text">
                                <RefreshCw className="w-4 h-4" aria-hidden /> {tx("חידוש")}
                            </button>
                        )}
                        {canChange && m.kind === "punch" && !fixing && (
                            <button type="button" onClick={() => setFixing(true)}
                                className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-control border border-line text-sm font-semibold text-ink hover:border-brand-text">
                                <PencilLine className="w-4 h-4" aria-hidden /> {tx("תיקון כניסות")}
                            </button>
                        )}
                    </div>
                    {fixing && (
                        <div className="rounded-control border border-line p-3 space-y-2">
                            <div className="flex gap-2">
                                <label className="text-xs text-ink-muted">{tx("כניסות (+/-)")}
                                    <input type="number" value={delta} onChange={e => setDelta(Number(e.target.value))} dir="ltr"
                                        className="block mt-1 w-20 min-h-10 rounded-control border border-line text-center tabular-nums" />
                                </label>
                                <label className="text-xs text-ink-muted flex-1">{tx("סיבה")}
                                    <input value={reason} onChange={e => setReason(e.target.value)} maxLength={160} placeholder={tx("למשל: מתנה")}
                                        className="block mt-1 w-full min-h-10 rounded-control border border-line px-2" />
                                </label>
                            </div>
                            <div className="flex gap-2">
                                <button type="button" disabled={busy || !delta || !reason.trim()}
                                    onClick={() => act(`/api/classes/memberships/${m.id}/adjust`, { delta, reason }, tx("הכניסות תוקנו"))}
                                    className="min-h-10 px-4 rounded-control bg-brand text-on-brand text-sm font-bold disabled:opacity-40">{tx("שמירה")}</button>
                                <button type="button" onClick={() => setFixing(false)} className="min-h-10 px-3 text-sm text-ink-muted">{tx("ביטול")}</button>
                            </div>
                        </div>
                    )}
                    <MembershipChanges m={m} canChange={canChange} onDone={next => { setM(next); onChanged(); }} />
                    {m.kind === "punch" && m.entries.length > 0 && (
                        <div>
                            <p className="text-xs font-semibold text-ink-muted mb-1">{tx("יומן הכניסות")}</p>
                            <ul className="divide-y divide-line rounded-control border border-line">
                                {[...m.entries].reverse().map((e, i) => (
                                    <li key={i} className="px-3 py-2 flex items-start justify-between gap-2">
                                        <span className="text-ink">{ENTRY_TEXT(e)}</span>
                                        <span className="text-xs text-ink-subtle tabular-nums shrink-0" dir="ltr">{ilDate(e.at)} {ilTime(e.at)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {m.bookings.length > 0 && (
                        <div>
                            <p className="text-xs font-semibold text-ink-muted mb-1">{tx("שיעורים")}</p>
                            <ul className="divide-y divide-line rounded-control border border-line">
                                {m.bookings.map(b => (
                                    <li key={b.id} className="px-3 py-2 flex items-center justify-between gap-2">
                                        <span className="text-ink">{b.class_name}</span>
                                        <span className="text-xs text-ink-muted tabular-nums" dir="ltr">{ilDate(b.starts_at)} {ilTime(b.starts_at)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </BottomSheet>
    );
}

function Fees({ canWaive, canPay }: { canWaive: boolean; canPay: boolean }) {
    const [fees, setFees] = useState<Fee[] | null>(null);
    const [waiving, setWaiving] = useState<string | null>(null);
    const [paying, setPaying] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [reason, setReason] = useState("");
    const load = useCallback(() => { apiFetch<Fee[]>("/api/classes/fees").then(setFees).catch(() => setFees([])); }, []);
    useEffect(() => { load(); }, [load]);

    const waive = async (id: string) => {
        try {
            await apiFetch(`/api/classes/fees/${id}/waive`, { method: "POST", body: JSON.stringify({ reason }) });
            toast.success(tx("החיוב נמחל"));
            setWaiving(null);
            setReason("");
            load();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
        }
    };

    const pay = async (id: string, p: { method: string; send_receipt: boolean }) => {
        setBusy(true);
        try {
            await apiFetch(`/api/classes/fees/${id}/pay`, { method: "POST", body: JSON.stringify(p) });
            toast.success(tx("התשלום נרשם — החיוב שולם"));
            setPaying(null);
            load();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הפעולה נכשלה"));
        } finally {
            setBusy(false);
        }
    };

    if (fees === null) return <Loader2 className="w-6 h-6 text-brand-text animate-spin" aria-label={tx("טוען")} />;
    const total = fees.reduce((a, f) => a + f.amount_cents, 0);
    return (
        <div className="space-y-3">
            <p className="text-sm text-ink-muted">
                {tx("חיובים שנרשמו לפי כללי הביטול המאוחר ואי-ההגעה. הם נשמרים כחוב על הלקוח — המערכת לא גובה אותם.")}
                {fees.length > 0 && <span className="font-semibold text-ink tabular-nums">{tx(" סה״כ פתוח: ")}{shekels(total)}</span>}
            </p>
            {fees.length === 0 ? (
                <p className="text-sm text-ink-muted bg-white border border-line rounded-card px-5 py-8 text-center">{tx("אין חיובים פתוחים.")}</p>
            ) : (
                <ul className="bg-white rounded-card border border-line/70 divide-y divide-line">
                    {fees.map(f => (
                        <li key={f.id} className="px-4 py-3 space-y-2">
                            <div className="flex items-center gap-3">
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-ink truncate">{f.client_name}</p>
                                    <p className="text-xs text-ink-muted truncate">{f.reason}</p>
                                </div>
                                <span className="text-sm font-bold text-danger tabular-nums">{shekels(f.amount_cents)}</span>
                                {canPay && paying !== f.id && waiving !== f.id && (
                                    <button type="button" onClick={() => setPaying(f.id)}
                                        className="min-h-9 px-3 rounded-control bg-success hover:bg-success/90 text-white text-xs font-bold">{tx("תשלום")}</button>
                                )}
                                {canWaive && waiving !== f.id && paying !== f.id && (
                                    <button type="button" onClick={() => { setWaiving(f.id); setReason(""); }}
                                        className="min-h-9 px-3 rounded-control border border-line text-xs font-semibold text-ink hover:border-line-strong">{tx("מחילה")}</button>
                                )}
                            </div>
                            {paying === f.id && (
                                <PayForm defaultAmountCents={f.amount_cents} fixedAmount busy={busy} onCancel={() => setPaying(null)}
                                    onPay={p => pay(f.id, { method: p.method, send_receipt: p.send_receipt })} />
                            )}
                            {waiving === f.id && (
                                <div className="flex gap-2">
                                    <input value={reason} onChange={e => setReason(e.target.value)} maxLength={200} autoFocus placeholder={tx("סיבת המחילה")}
                                        className="flex-1 min-h-10 rounded-control border border-line px-2 text-sm" />
                                    <button type="button" onClick={() => waive(f.id)} disabled={!reason.trim()}
                                        className="min-h-10 px-3 rounded-control bg-brand text-on-brand text-sm font-bold disabled:opacity-40">{tx("מחילה")}</button>
                                    <button type="button" onClick={() => setWaiving(null)} className="min-h-10 px-2 text-sm text-ink-muted">{tx("ביטול")}</button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
