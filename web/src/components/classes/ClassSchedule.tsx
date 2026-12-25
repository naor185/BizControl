"use client";

import { cn } from "@/lib/utils";
import PickerBox from "@/components/ui/picker-box";
import { useCallback, useEffect, useState } from "react";
import {
    ChevronRight, ChevronLeft, Users, DoorOpen, UserRound, Ban, PencilLine, Loader2, TriangleAlert, GraduationCap,
} from "lucide-react";
import BottomSheet from "@/components/ui/bottom-sheet";
import SessionBookings from "@/components/classes/SessionBookings";
import CourseEnrollments from "@/components/classes/CourseEnrollments";
import SessionWaitlist from "@/components/classes/SessionWaitlist";
import { apiFetch } from "@/lib/api";
import { toast } from "@/lib/toast";
import type { Terms } from "@/lib/useTerms";
import {
    type ClassSession, type Room, type StaffMember, type DryRun,
    DAY_LONG, ilTime, ilDate, ilDay, weekStart, shiftDay, dayLabel, clashLine, staffName, classPermissions,
} from "@/lib/classes";

import { tx } from "@/lib/i18n";
// The week's classes, day by day (Sunday first). A class opens in a sheet: its details, the class list
// (booking a client in, attendance, cancelling), and — for owner/admin — changing or cancelling it. Both ask the server first (dry_run)
// and show clashes and how many booked clients will get a message before anything is saved.

const todayIso = () => new Date().toISOString();

export default function ClassSchedule({ rooms, staff, terms, role, userId, openSessionId }: {
    rooms: Room[]; staff: StaffMember[]; terms: Terms; role: string | null; userId: string | null; openSessionId?: string | null;
}) {
    const [week, setWeek] = useState(() => weekStart(todayIso()));
    const [room, setRoom] = useState("");
    const [sessions, setSessions] = useState<ClassSession[] | null>(null);
    const [openId, setOpenId] = useState<string | null>(null);

    const load = useCallback(() => {
        const q = `start=${week}T00:00:00&end=${shiftDay(week, 7)}T00:00:00${room ? `&room_id=${room}` : ""}`;
        apiFetch<ClassSession[]>(`/api/classes/sessions?${q}`)
            .then(setSessions)
            .catch(e => { setSessions([]); toast.error(e instanceof Error ? e.message : tx("טעינה נכשלה")); });
    }, [week, room]);

    useEffect(() => { load(); }, [load]);

    // Arriving from the calendar with ?session=…: jump to its week and open it.
    useEffect(() => {
        if (!openSessionId) return;
        apiFetch<ClassSession>(`/api/classes/sessions/${openSessionId}`)
            .then(s => { setWeek(weekStart(s.starts_at)); setOpenId(s.id); })
            .catch(() => toast.error(tx("השיעור לא נמצא")));
    }, [openSessionId]);

    const today = ilDay(todayIso());
    const days = Array.from({ length: 7 }, (_, i) => shiftDay(week, i));
    const thisWeek = weekStart(todayIso());

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-control border border-line bg-white">
                    <button type="button" onClick={() => setWeek(w => shiftDay(w, -7))} aria-label={tx("השבוע הקודם")}
                        className="w-11 h-11 flex items-center justify-center text-ink-muted hover:text-brand-text">
                        <ChevronRight className="ltr:-scale-x-100 w-5 h-5" aria-hidden />
                    </button>
                    <span dir="ltr" className="px-2 text-sm font-semibold text-ink tabular-nums min-w-[7.5rem] text-center">
                        {dayLabel(week)} – {dayLabel(shiftDay(week, 6))}
                    </span>
                    <button type="button" onClick={() => setWeek(w => shiftDay(w, 7))} aria-label={tx("השבוע הבא")}
                        className="w-11 h-11 flex items-center justify-center text-ink-muted hover:text-brand-text">
                        <ChevronLeft className="ltr:-scale-x-100 w-5 h-5" aria-hidden />
                    </button>
                </div>
                {week !== thisWeek && (
                    <button type="button" onClick={() => setWeek(thisWeek)}
                        className="min-h-11 px-3 rounded-control border border-line bg-white text-sm text-ink hover:border-brand-text">
                        {tx("השבוע")}
                    </button>
                )}
                {rooms.length > 1 && (
                    <select value={room} onChange={e => setRoom(e.target.value)} aria-label={tx("חדר")}
                        className="min-h-11 rounded-control border border-line bg-white px-3 text-sm text-ink ms-auto">
                        <option value="">{tx("כל החדרים")}</option>
                        {rooms.filter(r => r.is_active).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                )}
            </div>

            {sessions === null ? (
                <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 text-brand-text animate-spin" aria-label={tx("טוען")} /></div>
            ) : (
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                    {days.map((day, i) => {
                        const items = sessions.filter(s => ilDay(s.starts_at) === day);
                        return (
                            <section key={day} aria-label={tx("יום {0}", { 0: DAY_LONG[i] })}
                                className={`rounded-card border p-2.5 ${day === today ? "border-brand/25 bg-brand-soft/40" : "border-line/70 bg-white"}`}>
                                <h3 className="flex items-baseline justify-between px-1 pb-2">
                                    <span className={`text-sm font-bold ${day === today ? "text-brand-text" : "text-ink"}`}>{DAY_LONG[i]}</span>
                                    <span className="text-xs text-ink-muted tabular-nums">{dayLabel(day)}</span>
                                </h3>
                                {items.length === 0 ? (
                                    <p className="text-xs text-ink-subtle px-1 pb-1">{tx("אין שיעורים")}</p>
                                ) : (
                                    <ul className="space-y-2">
                                        {items.map(s => (
                                            <li key={s.id}><SessionRow s={s} onOpen={() => setOpenId(s.id)} /></li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        );
                    })}
                </div>
            )}

            {openId && (
                <SessionSheet id={openId} rooms={rooms} staff={staff} terms={terms} role={role} userId={userId}
                    onClose={() => setOpenId(null)} onChanged={load} />
            )}
        </div>
    );
}

function SessionRow({ s, onOpen }: { s: ClassSession; onOpen: () => void }) {
    const canceled = s.status !== "scheduled" && s.status !== "done";
    const full = s.booked >= s.capacity;
    return (
        <button type="button" onClick={onOpen}
            className={`w-full text-start rounded-control border px-2.5 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-text ${canceled ? "border-line bg-surface-muted opacity-70" : "border-line bg-white hover:border-brand/25"}`}>
            <span className="flex items-center justify-between gap-2">
                <span dir="ltr" className="text-xs font-semibold text-ink-muted tabular-nums whitespace-nowrap">{ilTime(s.starts_at)}–{ilTime(s.ends_at)}</span>
                {canceled ? (
                    <span className="text-[11px] font-semibold text-danger bg-danger-soft rounded-full px-1.5">{tx("בוטל")}</span>
                ) : (
                    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums rounded-full px-1.5 ${full ? "text-warning bg-warning-soft" : "text-ink-muted bg-surface-muted"}`}>
                        <Users className="w-3 h-3" aria-hidden />{s.booked}/{s.capacity}
                    </span>
                )}
            </span>
            <span className={`mt-1 flex items-start gap-1.5 text-sm font-semibold text-ink ${canceled ? "line-through decoration-slate-400" : ""}`}>
                <span className="w-2 h-2 mt-1.5 rounded-full shrink-0" style={{ background: s.color }} aria-hidden />
                <span className="line-clamp-2 leading-snug">{s.name}</span>
            </span>
            {(s.room_name || s.instructor_name) && (
                <span className="mt-0.5 block text-xs text-ink-muted truncate">
                    {[s.room_name, s.instructor_name].filter(Boolean).join(" · ")}
                </span>
            )}
        </button>
    );
}

type Mode = "view" | "change" | "cancel";

/** One class: its details, the class list (SessionBookings), and — for owner/admin — change or cancel it.
 *  Used by the schedule and by the calendar. */
export function SessionSheet({ id, rooms, staff, terms, role, userId, onClose, onChanged }: {
    id: string; rooms: Room[]; staff: StaffMember[]; terms: Terms; role: string | null; userId: string | null;
    onClose: () => void; onChanged: () => void;
}) {
    const [s, setS] = useState<ClassSession | null>(null);
    const [missing, setMissing] = useState<string | null>(null);
    const [mode, setMode] = useState<Mode>("view");

    const reload = useCallback(() => {
        apiFetch<ClassSession>(`/api/classes/sessions/${id}`).then(setS)
            .catch(e => setMissing(e instanceof Error ? e.message : tx("השיעור לא נמצא")));
    }, [id]);
    useEffect(() => { reload(); }, [reload]);

    const done = (msg: string) => { toast.success(msg); setMode("view"); reload(); onChanged(); };
    const open = s && s.status === "scheduled" && new Date(s.starts_at) > new Date();
    const perms = classPermissions(role, userId, s?.instructor_id ?? null);

    return (
        <BottomSheet open onClose={onClose} title={s ? s.name : tx("שיעור")} className="sm:max-w-lg">
            {missing ? (
                <p className="px-5 py-8 text-sm text-ink-muted text-center">{missing}</p>
            ) : !s ? (
                <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 text-brand-text animate-spin" aria-label={tx("טוען")} /></div>
            ) : (
                <div className="px-5 py-4 space-y-4 overflow-y-auto min-h-0">
                    <div className="space-y-1.5 text-sm">
                        <p className="font-semibold text-ink tabular-nums">
                            {tx("יום")} {DAY_LONG[new Date(`${ilDay(s.starts_at)}T12:00:00Z`).getUTCDay()]} {ilDate(s.starts_at)}, <span dir="ltr">{ilTime(s.starts_at)}–{ilTime(s.ends_at)}</span>
                        </p>
                        {s.room_name && <p className="flex items-center gap-2 text-ink-muted"><DoorOpen className="w-4 h-4" aria-hidden />{tx("חדר: ")}{s.room_name}</p>}
                        {s.instructor_name && <p className="flex items-center gap-2 text-ink-muted"><UserRound className="w-4 h-4" aria-hidden />{terms.staff}: {s.instructor_name}</p>}
                        {s.is_course && <p className="flex items-center gap-2 text-ink-muted"><GraduationCap className="w-4 h-4" aria-hidden />{tx("חלק מקורס")}</p>}
                        {s.detached && s.status === "scheduled" && <p className="text-xs text-ink-muted">{tx("השיעור הזה שונה בנפרד — שינויים בשיעור הקבוע לא חלים עליו.")}</p>}
                        {s.status !== "scheduled" && s.status !== "done" && (
                            <p className="text-sm text-danger bg-danger-soft rounded-control px-3 py-2">
                                {tx("השיעור בוטל")}{s.cancel_reason ? `: ${s.cancel_reason}` : "."}
                            </p>
                        )}
                    </div>

                    {mode === "view" && (
                        <>
                            {s.is_course && s.template_id && (
                                <CourseEnrollments templateId={s.template_id} terms={terms}
                                    perms={{ book: perms.book, override: perms.override, refund: perms.change }}
                                    onChanged={() => { reload(); onChanged(); }} />
                            )}
                            <SessionBookings s={s} terms={terms} perms={perms} onChanged={next => { setS(next); onChanged(); }} />
                            <SessionWaitlist s={s} canManage={perms.book} onChanged={next => { setS(next); onChanged(); }} />
                            {perms.change && open && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                    <button type="button" onClick={() => setMode("change")}
                                        className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-control border border-line text-sm font-semibold text-ink hover:border-brand-text">
                                        <PencilLine className="w-4 h-4" aria-hidden /> {tx("שינוי השיעור")}
                                    </button>
                                    <button type="button" onClick={() => setMode("cancel")}
                                        className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-control border border-danger/25 text-sm font-semibold text-danger hover:bg-danger-soft">
                                        <Ban className="w-4 h-4" aria-hidden /> {tx("ביטול השיעור")}
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                    {mode === "change" && <ChangeForm s={s} rooms={rooms} staff={staff} terms={terms} onBack={() => setMode("view")} onDone={() => done(tx("השיעור עודכן"))} />}
                    {mode === "cancel" && <CancelForm s={s} terms={terms} onBack={() => setMode("view")} onDone={() => done(tx("השיעור בוטל"))} />}
                </div>
            )}
        </BottomSheet>
    );
}

const field = "w-full min-h-11 rounded-control border border-line bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-text";

/** What the server's dry run found — shown before saving. `action` = what happens to the booked clients (empty: the caller asks). */
export function DryRunNotice({ r, terms, action }: { r: DryRun; terms: Terms; action: string }) {
    if (r.clashes.room.length) {
        return (
            <div role="alert" className="rounded-control bg-danger-soft border border-danger/25 px-3 py-2 text-sm text-danger">
                <p className="font-semibold">{tx("החדר תפוס באותה שעה:")}</p>
                <ul className="mt-1 space-y-0.5">{r.clashes.room.slice(0, 4).map(c => <li key={c.starts_at}>{clashLine(c)}</li>)}</ul>
                {r.clashes.room.length > 4 && <p className="mt-1">{tx("ועוד ")}{r.clashes.room.length - 4}</p>}
            </div>
        );
    }
    return (
        <>
            {r.clashes.instructor.length > 0 && (
                <div className="rounded-control bg-warning-soft border border-warning/25 px-3 py-2 text-sm text-warning">
                    <p className="flex items-center gap-1.5 font-semibold"><TriangleAlert className="w-4 h-4" aria-hidden />{tx("חפיפה ל")}{terms.staff}:</p>
                    <ul className="mt-1 space-y-0.5">{r.clashes.instructor.slice(0, 4).map(c => <li key={c.kind + c.starts_at}>{clashLine(c)}</li>)}</ul>
                    {r.clashes.instructor.length > 4 && <p className="mt-1">{tx("ועוד ")}{r.clashes.instructor.length - 4}</p>}
                </div>
            )}
            {r.booked.clients > 0 && action && (
                <p className="rounded-control bg-brand-soft border border-brand/25 px-3 py-2 text-sm text-brand-text">
                    {r.booked.clients === 1 ? tx("{0} אחד/ת רשום/ה", { 0: terms.client }) : tx("{0} {1} רשומים", { 0: r.booked.clients, 1: terms.client_plural })} — {action}
                </p>
            )}
        </>
    );
}

function ChangeForm({ s, rooms, staff, terms, onBack, onDone }: {
    s: ClassSession; rooms: Room[]; staff: StaffMember[]; terms: Terms; onBack: () => void; onDone: () => void;
}) {
    const [f, setF] = useState({
        day: ilDay(s.starts_at), start_time: ilTime(s.starts_at),
        duration_minutes: Math.round((new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()) / 60000),
        room_id: s.room_id ?? "", instructor_id: s.instructor_id ?? "", capacity: s.capacity,
    });
    const [check, setCheck] = useState<DryRun | null>(null);
    const [busy, setBusy] = useState(false);
    const set = (patch: Partial<typeof f>) => { setF(v => ({ ...v, ...patch })); setCheck(null); };

    const body = (extra: object) => JSON.stringify({
        day: f.day, start_time: f.start_time, duration_minutes: f.duration_minutes, capacity: f.capacity,
        room_id: f.room_id || null, instructor_id: f.instructor_id || null, ...extra,
    });
    const submit = async () => {
        setBusy(true);
        try {
            if (!check) {
                const r = await apiFetch<DryRun>(`/api/classes/sessions/${s.id}`, { method: "PATCH", body: body({ dry_run: true }) });
                if (r.clashes.room.length || r.clashes.instructor.length || r.booked.clients) { setCheck(r); return; }
            }
            await apiFetch(`/api/classes/sessions/${s.id}`, { method: "PATCH", body: body({ confirm_clashes: true }) });
            onDone();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("השמירה נכשלה"));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-ink-muted">{tx("תאריך")}
                    <PickerBox type="date" label={tx("תאריך השיעור")} value={f.day} onChange={v => set({ day: v })} className={cn(`${field} mt-1`, "text-start")} />
                </label>
                <label className="text-xs font-semibold text-ink-muted">{tx("שעה")}
                    <PickerBox type="time" label={tx("שעה")} value={f.start_time} onChange={v => set({ start_time: v })} className={`${field} mt-1`} />
                </label>
                <label className="text-xs font-semibold text-ink-muted">{tx("משך (דקות)")}
                    <input type="number" min={5} max={600} value={f.duration_minutes} onChange={e => set({ duration_minutes: Number(e.target.value) })} className={`${field} mt-1 tabular-nums`} dir="ltr" />
                </label>
                <label className="text-xs font-semibold text-ink-muted">{tx("מקומות")}
                    <input type="number" min={Math.max(1, s.booked)} max={500} value={f.capacity} onChange={e => set({ capacity: Number(e.target.value) })} className={`${field} mt-1 tabular-nums`} dir="ltr" />
                </label>
                {rooms.length > 0 && (
                    <label className="text-xs font-semibold text-ink-muted">{tx("חדר")}
                        <select value={f.room_id} onChange={e => set({ room_id: e.target.value })} className={`${field} mt-1`}>
                            <option value="">{tx("בלי חדר")}</option>
                            {rooms.filter(r => r.is_active || r.id === s.room_id).map(r => <option key={r.id} value={r.id}>{r.name} ({r.capacity})</option>)}
                        </select>
                    </label>
                )}
                <label className="text-xs font-semibold text-ink-muted">{terms.staff}
                    <select value={f.instructor_id} onChange={e => set({ instructor_id: e.target.value })} className={`${field} mt-1`}>
                        <option value="">{tx("בלי שיבוץ")}</option>
                        {staff.map(u => <option key={u.id} value={u.id}>{staffName(u)}</option>)}
                    </select>
                </label>
            </div>
            {check && <DryRunNotice r={check} terms={terms} action={tx("יקבלו הודעה על השינוי.")} />}
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={submit} disabled={busy || !!check?.clashes.room.length}
                    className="inline-flex items-center gap-2 min-h-11 px-4 rounded-control bg-brand hover:bg-brand-hover disabled:opacity-40 text-on-brand text-sm font-bold">
                    {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                    {check ? (check.booked.clients ? tx("לשמור ולשלוח הודעה") : tx("לשמור בכל זאת")) : tx("שמירה")}
                </button>
                <button type="button" onClick={onBack} className="min-h-11 px-4 rounded-control text-sm text-ink-muted hover:text-ink">{tx("חזרה")}</button>
            </div>
        </div>
    );
}

function CancelForm({ s, terms, onBack, onDone }: { s: ClassSession; terms: Terms; onBack: () => void; onDone: () => void }) {
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const cancel = async () => {
        setBusy(true);
        try {
            await apiFetch(`/api/classes/sessions/${s.id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) });
            onDone();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : tx("הביטול נכשל"));
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="space-y-3">
            <p className="text-sm text-ink">
                {s.booked > 0
                    ? tx("{0} — כולם יקבלו הודעה שהשיעור בוטל.", { 0: s.booked === 1 ? tx("{0} אחד/ת רשום/ה", { 0: terms.client }) : tx("{0} {1} רשומים", { 0: s.booked, 1: terms.client_plural }) })
                    : tx("אין רשומים לשיעור הזה.")}
            </p>
            <label className="block text-xs font-semibold text-ink-muted">{tx("סיבה (לא חובה — מצורפת להודעה)")}
                <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={300} rows={2}
                    className="mt-1 w-full rounded-control border border-line px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-text" />
            </label>
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={cancel} disabled={busy}
                    className="inline-flex items-center gap-2 min-h-11 px-4 rounded-control bg-danger hover:bg-danger/90 disabled:opacity-40 text-white text-sm font-bold">
                    {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                    {tx("לבטל את השיעור")}
                </button>
                <button type="button" onClick={onBack} className="min-h-11 px-4 rounded-control text-sm text-ink-muted hover:text-ink">{tx("חזרה")}</button>
            </div>
        </div>
    );
}
