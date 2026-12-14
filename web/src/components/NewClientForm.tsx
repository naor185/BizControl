"use client";

// A new client — one form for every place a client is added: the clients screen, the calendar and the till (the owner,
// 2026-12-13: "let me fill in all the details for the club from here too — not required, but there — like everywhere
// else"). Only the name is required (and the phone where the screen asks for it); e-mail, birthday and notes are
// optional; "חבר מועדון" adds the client to the club at once. A change to this form shows everywhere.
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Crown } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import { tx } from "@/lib/i18n";
import BirthDateBox from "@/components/ui/birth-date-box";

export type CreatedClient = {
    id: string; full_name: string; phone: string | null; email?: string | null; birth_date?: string | null;
    is_club_member: boolean; loyalty_points?: number;
};

const FIELD = "w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-black/10 transition";

/** Lets the screen around the form save it — the calendar's "קבע תור חדש" saves a client typed in here, and only
 *  then the appointment (the owner, 2026-12-14: filled in name + phone, tapped "קבע תור חדש", nothing was saved —
 *  the form's own "שמור" was out of sight). null = not saved; the form shows why. */
export type NewClientFormHandle = { submit: () => Promise<CreatedClient | null> };

export default function NewClientForm({ onCreated, onCancel, phoneRequired = false, initialName = "", handle }: {
    onCreated: (c: CreatedClient) => void;
    onCancel?: () => void;
    phoneRequired?: boolean;            // the clients screen asks for it; the calendar and the till don't
    initialName?: string;               // what was typed in the search
    handle?: Ref<NewClientFormHandle>;
}) {
    const [name, setName] = useState(initialName);
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [notes, setNotes] = useState("");
    const [club, setClub] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const savingRef = useRef(false);
    const errorRef = useRef<HTMLParagraphElement>(null);
    // the error may be below the screen's edge when the save came from outside the form
    useEffect(() => { if (error) errorRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [error]);

    const save = async (): Promise<CreatedClient | null> => {
        if (savingRef.current) return null;
        setError(null);
        const fail = (m: string) => { setError(m); return null; };
        if (!name.trim()) return fail(tx("שם חובה"));
        if (phoneRequired && !phone.trim()) return fail(tx("יש להזין שם וטלפון"));
        if (birthDate) {
            const year = parseInt(birthDate.split("-")[0]);
            if (year < 1900 || year > new Date().getFullYear()) return fail(tx("תאריך לידה לא תקין — בדוק את השנה"));
        }
        savingRef.current = true;
        setSaving(true);
        try {
            const created = await apiFetch<CreatedClient>("/api/clients", {
                method: "POST",
                body: JSON.stringify({
                    full_name: name.trim(), phone: phone.trim() || null, email: email.trim() || null,
                    birth_date: birthDate || null, notes: notes.trim() || null, is_club_member: club,
                }),
            });
            toast.success(created.is_club_member ? tx("הלקוח נוסף כחבר מועדון ✅") : tx("לקוח נוסף בהצלחה ✅"));
            onCreated(created);
            return created;
        } catch (e) {
            const msg = String((e as Error)?.message || "");
            return fail(msg.includes("כבר קיים") || msg.includes("already") || msg.includes("duplicate")
                ? tx("לקוח עם מספר טלפון זה כבר קיים במערכת")
                : msg || tx("שגיאה ביצירת לקוח"));
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };
    useImperativeHandle(handle, () => ({ submit: save }));

    return (
        <div className="space-y-3.5">
            <label className="block">
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">{tx("שם מלא *")}</span>
                <input value={name} onChange={e => setName(e.target.value)} className={FIELD} autoFocus />
            </label>
            <label className="block">
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">{phoneRequired ? tx("טלפון *") : tx("טלפון")}</span>
                <input value={phone} onChange={e => setPhone(e.target.value)} type="tel" inputMode="tel" dir="ltr" className={FIELD} />
            </label>
            <label className="block">
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">{tx("אימייל")}</span>
                <input value={email} onChange={e => setEmail(e.target.value)} type="email" dir="ltr" className={FIELD} />
            </label>
            <div>
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">{tx("תאריך לידה")}</span>
                <BirthDateBox label={tx("תאריך לידה")} value={birthDate} onChange={setBirthDate}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-2.5 text-sm outline-none focus:ring-2 focus:ring-black/10 transition text-start" />
            </div>
            <label className="block">
                <span className="block text-xs font-semibold text-slate-600 mb-1.5">{tx("הערות")}</span>
                <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} className={`${FIELD} resize-none`} />
            </label>
            <label className="flex items-center gap-3 cursor-pointer p-3 bg-amber-50 rounded-xl border border-amber-100">
                <input type="checkbox" checked={club} onChange={e => setClub(e.target.checked)} className="w-4 h-4 rounded accent-black" />
                <Crown className="w-4 h-4 text-amber-700 shrink-0" aria-hidden />
                <span>
                    <span className="block text-sm font-bold text-amber-800">{tx("חבר מועדון")}</span>
                    <span className="block text-xs text-amber-600">{tx("מקבל הטבות ונקודות")}</span>
                </span>
            </label>

            {error && <p ref={errorRef} role="alert" className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700 font-medium">{error}</p>}

            <div className="flex gap-3">
                {onCancel && (
                    <button type="button" onClick={onCancel}
                        className="flex-1 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition">
                        {tx("ביטול")}
                    </button>
                )}
                <button type="button" onClick={save} disabled={saving}
                    className="flex-1 py-2.5 text-sm font-semibold text-white bg-black hover:bg-slate-800 rounded-xl transition disabled:opacity-50">
                    {saving ? tx("שומר...") : tx("שמור")}
                </button>
            </div>
        </div>
    );
}
