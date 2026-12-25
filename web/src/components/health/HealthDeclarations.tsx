"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Check, Copy, HeartPulse, PenLine, Printer, Send, Trash2, TriangleAlert, X } from "lucide-react";
import { API_BASE, apiFetch, getToken } from "@/lib/api";
import { toast } from "@/lib/toast";
import HealthFormFill, { type ClientPart, type HealthAnswer, type HealthFormView } from "./HealthFormFill";
import SignaturePad from "./SignaturePad";

import { tx, intl } from "@/lib/i18n";
// The health declarations of an appointment, or of a client (their file) — and the full screen they're signed on:
// the client fills and signs on the studio's device (or from a link sent on WhatsApp, app/health/[token]),
// hands it over, and the one giving the service signs.
// The rules: app/services/health_forms.py.

export type DeclarationRow = {
    id: string; status: "waiting_client" | "waiting_performer" | "signed"; title: string;
    appointment_id: string | null; appointment_at: string | null; appointment_title: string | null;
    client_signed_at: string | null; client_signed_via: "studio" | "link" | null; performer_name: string | null;
    performer_signed_at: string | null; link_sent_at: string | null; created_at: string | null; flagged: string[];
    link: string | null;          // while it waits for the client
};
export type Declaration = DeclarationRow & HealthFormView & {
    answers: Record<string, HealthAnswer> | null; age: number | null;
    client_signature: string | null; performer_signature: string | null; client_id: string; client_phone: string | null;
};

const STATUS: Record<DeclarationRow["status"], { label: string; cls: string }> = {
    waiting_client:    { label: tx("ממתין למילוי הלקוח"), cls: "bg-surface-muted text-ink-muted" },
    waiting_performer: { label: tx("ממתין לחתימת המבצע"), cls: "bg-warning-soft text-warning" },
    signed:            { label: tx("חתום"),                cls: "bg-success-soft text-success" },
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(intl(), { dateStyle: "short", timeStyle: "short" }) : "");

// a file of the form, fetched with the signed-in user's token (it isn't at an open address)
export function useFormFile(fileId: string | null | undefined): string | null {
    const [src, setSrc] = useState<string | null>(null);
    useEffect(() => {
        if (!fileId) return;
        let url: string | null = null;
        let gone = false;
        fetch(`${API_BASE}/api/health-form/files/${fileId}`, { headers: { Authorization: `Bearer ${getToken() ?? ""}` } })
            .then(r => (r.ok ? r.blob() : Promise.reject()))
            .then(b => { if (!gone) { url = URL.createObjectURL(b); setSrc(url); } })
            .catch(() => { if (!gone) setSrc(null); });
        return () => { gone = true; if (url) URL.revokeObjectURL(url); };
    }, [fileId]);
    return fileId ? src : null;
}

function SignFlow({ declarationId, onClose }: { declarationId: string; onClose: () => void }) {
    const [d, setD] = useState<Declaration | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [handedOver, setHandedOver] = useState(false);
    const [signature, setSignature] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const fileSrc = useFormFile(d?.file?.id);

    useEffect(() => {
        apiFetch<Declaration>(`/api/health-declarations/${declarationId}`).then(setD)
            .catch(e => setErr(e instanceof Error ? e.message : tx("הטעינה נכשלה")));
    }, [declarationId]);

    const clientSigns = async (part: ClientPart) => {
        setD(await apiFetch<Declaration>(`/api/health-declarations/${declarationId}/client`, { method: "POST", body: JSON.stringify(part) }));
        window.scrollTo({ top: 0 });
    };
    const performerSigns = async () => {
        if (!signature) return;
        setSaving(true); setErr(null);
        try {
            setD(await apiFetch<Declaration>(`/api/health-declarations/${declarationId}/performer`, { method: "POST", body: JSON.stringify({ signature }) }));
        } catch (e) {
            setErr(e instanceof Error ? e.message : tx("החתימה נכשלה"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[70] bg-surface-muted overflow-y-auto" role="dialog" aria-modal="true">
            {/* below the phone's clock and battery — the X sat next to the battery (the owner, 2026-10-12) */}
            <div className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-line" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
                <div className="max-w-2xl mx-auto px-4 h-14 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-bold text-ink"><HeartPulse className="h-5 w-5 text-danger" aria-hidden />{tx(" הצהרת בריאות")}</span>
                    <button onClick={onClose} aria-label={tx("סגירה")} className="p-2 -m-2 text-ink-muted hover:text-ink"><X className="h-6 w-6" /></button>
                </div>
            </div>
            <div className="max-w-2xl mx-auto px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]">
                {!d ? (
                    <p className="text-center text-ink-subtle py-16">{err ?? tx("טוען...")}</p>
                ) : d.status === "waiting_client" ? (
                    <HealthFormFill form={d} fileSrc={fileSrc} onSubmit={clientSigns} />
                ) : d.status === "waiting_performer" && !handedOver && d.client_signed_via === "studio" ? (
                    <div className="text-center space-y-6 py-16">
                        <Check className="h-14 w-14 mx-auto text-success" aria-hidden />
                        <div>
                            <p className="text-2xl font-black text-ink">{tx("תודה, ")}{d.client_name}!</p>
                            <p className="text-ink-muted mt-2">{tx("אפשר להחזיר את המכשיר לצוות.")}</p>
                        </div>
                        <button onClick={() => setHandedOver(true)} className="px-6 py-3 rounded-card bg-ink text-white font-bold">
                            {tx("המשך לחתימת המבצע")}
                        </button>
                    </div>
                ) : d.status === "waiting_performer" ? (
                    <div className="space-y-6">
                        <div>
                            <h2 className="text-xl font-black text-ink">{tx("חתימת המבצע")}</h2>
                            <p className="text-sm text-ink-muted mt-1">{d.client_name}{tx(" מילא/ה וחתם/ה ")}{when(d.client_signed_at)}{d.client_signed_via === "link" ? tx(" מהטלפון") : ""}.</p>
                        </div>
                        <Answers d={d} />
                        <SignaturePad label={tx("חתימת המבצע")} onChange={setSignature} />
                        {err && <p className="text-sm text-danger">{err}</p>}
                        <button onClick={performerSigns} disabled={!signature || saving}
                            className="w-full py-4 rounded-card bg-ink text-white text-lg font-bold disabled:opacity-40">
                            {saving ? tx("שומר...") : tx("חתימה ושמירה")}
                        </button>
                    </div>
                ) : (
                    <div className="text-center space-y-6 py-16">
                        <Check className="h-14 w-14 mx-auto text-success" aria-hidden />
                        <p className="text-2xl font-black text-ink">{tx("ההצהרה חתומה ונשמרה")}</p>
                        <p className="text-ink-muted">{tx("בתור ובתיק של ")}{d.client_name}.</p>
                        <div className="flex justify-center gap-3">
                            <Link href={`/health-declarations/${d.id}`} className="px-5 py-3 rounded-card bg-surface-muted font-bold text-ink inline-flex items-center gap-2">
                                <Printer className="h-4 w-4" aria-hidden /> {tx("צפייה והדפסה")}
                            </Link>
                            <button onClick={onClose} className="px-6 py-3 rounded-card bg-ink text-white font-bold">{tx("סיום")}</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

// the client's answers — "yes" marked, so the one giving the service sees it first
export function Answers({ d }: { d: Declaration }) {
    return (
        <ol className="rounded-card border border-line bg-white divide-y divide-line">
            {d.questions.map((q, i) => {
                const a = d.answers?.[q.id] ?? {};
                const yes = a.answer === "yes";
                return (
                    <li key={q.id} className={`px-4 py-3 ${yes ? "bg-warning-soft" : ""}`}>
                        <div className="flex items-start justify-between gap-3">
                            <p className="text-sm text-ink"><span className="text-ink-subtle tabular-nums me-1">{i + 1}.</span>{q.text}</p>
                            {q.kind === "yes_no" && (
                                <span className={`shrink-0 text-sm font-bold ${yes ? "text-warning" : "text-ink-muted"}`}>{yes ? tx("כן") : tx("לא")}</span>
                            )}
                        </div>
                        {(a.details || a.text) && <p className="text-sm text-ink mt-1 whitespace-pre-wrap">{a.details || a.text}</p>}
                    </li>
                );
            })}
        </ol>
    );
}

type Overview = { enabled: boolean; in_force: { id: string; client_signed_at: string } | null; rows: DeclarationRow[] };

// boxClassName: the frame around it — not drawn at all when the business turned the declaration off and there's
// nothing to show
export default function HealthDeclarations({ clientId, appointmentId, boxClassName = "" }: {
    clientId: string; appointmentId?: string; boxClassName?: string;
}) {
    const [rows, setRows] = useState<DeclarationRow[] | null>(null);
    const [enabled, setEnabled] = useState(true);
    const [inForce, setInForce] = useState<Overview["in_force"]>(null);
    const [open, setOpen] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const load = useCallback(() => {
        const q = appointmentId ? `appointment_id=${appointmentId}` : `client_id=${clientId}`;
        apiFetch<Overview>(`/api/health-declarations?${q}`)
            .then(o => { setRows(o.rows); setEnabled(o.enabled); setInForce(o.in_force); })
            .catch(() => setRows([]));
    }, [clientId, appointmentId]);
    useEffect(() => { load(); }, [load]);

    // open one (an appointment's open one is reused) — to fill now on this device, or to send the link
    const start = async (then: "fill" | "send") => {
        setBusy(true); setErr(null);
        try {
            const d = await apiFetch<Declaration>("/api/health-declarations", {
                method: "POST", body: JSON.stringify({ client_id: clientId, appointment_id: appointmentId ?? null }),
            });
            if (then === "fill") setOpen(d.id);
            else await sendLink(d.id);
        } catch (e) {
            setErr(e instanceof Error ? e.message : tx("הפתיחה נכשלה"));
        } finally {
            setBusy(false);
        }
    };
    const sendLink = async (id: string) => {
        setErr(null);
        try {
            await apiFetch(`/api/health-declarations/${id}/send-link`, { method: "POST" });
            toast.success(tx("הקישור נשלח ללקוח ב-WhatsApp"));
        } catch (e) {
            setErr(e instanceof Error ? e.message : tx("השליחה נכשלה"));
        }
        load();
    };
    const copyLink = async (link: string) => {
        try {
            await navigator.clipboard.writeText(link);
            toast.success(tx("הקישור הועתק"));
        } catch {
            window.prompt(tx("העתיקו את הקישור:"), link);
        }
    };
    const remove = async (id: string) => {
        if (!window.confirm(tx("למחוק את ההצהרה שעוד לא מולאה?"))) return;
        try {
            await apiFetch(`/api/health-declarations/${id}`, { method: "DELETE" });
            load();
        } catch (e) {
            setErr(e instanceof Error ? e.message : tx("המחיקה נכשלה"));
        }
    };

    const pending = rows?.some(r => r.status !== "signed");
    if (rows === null || (!enabled && rows.length === 0)) return null;
    // a declaration the client filled that still counts — from another appointment (on this one it's in the list)
    const forceElsewhere = inForce && !rows.some(r => r.id === inForce.id) ? inForce : null;
    return (
        <div className={`space-y-2 ${boxClassName}`}>
            <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                    <HeartPulse className="h-4 w-4 text-danger" aria-hidden /> {tx("הצהרת בריאות")}
                </span>
                {enabled && !(appointmentId && pending) && (
                    <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => start("send")} disabled={busy}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border border-line bg-white text-ink text-xs font-bold hover:bg-surface-muted disabled:opacity-50">
                            <Send className="h-3.5 w-3.5" aria-hidden /> {tx("שליחת קישור")}
                        </button>
                        <button type="button" onClick={() => start("fill")} disabled={busy}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-ink text-white text-xs font-bold hover:bg-ink/90 disabled:opacity-50">
                            <PenLine className="h-3.5 w-3.5" aria-hidden /> {busy ? tx("רגע...") : (rows.length && appointmentId) || forceElsewhere ? tx("הצהרה חדשה") : tx("מילוי וחתימה")}
                        </button>
                    </div>
                )}
            </div>
            {err && <p className="text-xs text-danger">{err}</p>}
            {forceElsewhere && (
                <p className="flex items-center gap-1.5 text-xs text-success bg-success-soft rounded-control px-2.5 py-1.5">
                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    {tx("יש הצהרה בתוקף מ-")}{new Date(forceElsewhere.client_signed_at).toLocaleDateString(intl())} {tx("— לא צריך חדשה.")}
                    <Link href={`/health-declarations/${forceElsewhere.id}`} className="font-bold underline ms-auto">{tx("צפייה")}</Link>
                </p>
            )}
            {rows.length === 0 ? (
                !forceElsewhere && <p className="text-xs text-ink-subtle">{tx("עוד לא נחתמה הצהרת בריאות")}{appointmentId ? tx(" לתור הזה") : ""}.</p>
            ) : (
                <ul className="space-y-2">
                    {rows.map(r => (
                        <li key={r.id} className="rounded-control border border-line bg-white px-3 py-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2 flex-wrap text-xs">
                                    <span className={`font-bold px-2 py-0.5 rounded-full ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>
                                    {!appointmentId && inForce?.id === r.id && <span className="font-bold px-2 py-0.5 rounded-full bg-success text-white">{tx("בתוקף")}</span>}
                                    <span className="text-ink-muted">
                                        {r.status === "signed" ? tx("נחתם {0}", { 0: when(r.performer_signed_at) })
                                            : r.status === "waiting_performer" ? tx("הלקוח חתם {0}{1}", { 0: when(r.client_signed_at), 1: r.client_signed_via === "link" ? tx(" מהטלפון") : "" })
                                            : r.link_sent_at ? tx("קישור נשלח {0}", { 0: when(r.link_sent_at) }) : tx("נפתח {0}", { 0: when(r.created_at) })}
                                        {!appointmentId && r.appointment_at ? tx(" · לתור {0}", { 0: new Date(r.appointment_at).toLocaleDateString(intl()) }) : ""}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1">
                                    {r.status === "signed" ? (
                                        <Link href={`/health-declarations/${r.id}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control text-xs font-bold text-ink hover:bg-line/70">
                                            <Printer className="h-3.5 w-3.5" aria-hidden /> {tx("צפייה")}
                                        </Link>
                                    ) : (
                                        <button type="button" onClick={() => setOpen(r.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control text-xs font-bold bg-ink text-white">
                                            <PenLine className="h-3.5 w-3.5" aria-hidden /> {r.status === "waiting_client" ? tx("מילוי וחתימה") : tx("חתימת המבצע")}
                                        </button>
                                    )}
                                    {r.status === "waiting_client" && r.link && (
                                        <>
                                            <button type="button" onClick={() => sendLink(r.id)} title={r.link_sent_at ? tx("לשלוח שוב ב-WhatsApp") : tx("שליחה ב-WhatsApp")}
                                                aria-label={r.link_sent_at ? tx("לשלוח שוב ב-WhatsApp") : tx("שליחה ב-WhatsApp")}
                                                className="p-1.5 rounded-control text-ink-muted hover:text-ink hover:bg-line/70">
                                                <Send className="h-3.5 w-3.5" />
                                            </button>
                                            <button type="button" onClick={() => copyLink(r.link as string)} title={tx("העתקת הקישור")} aria-label={tx("העתקת הקישור")}
                                                className="p-1.5 rounded-control text-ink-muted hover:text-ink hover:bg-line/70">
                                                <Copy className="h-3.5 w-3.5" />
                                            </button>
                                        </>
                                    )}
                                    {r.status === "waiting_client" && (
                                        <button type="button" onClick={() => remove(r.id)} aria-label={tx("מחיקה")} className="p-1.5 rounded-control text-ink-subtle hover:text-danger hover:bg-danger-soft">
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>
                            {r.flagged.length > 0 && (
                                <p className="flex items-start gap-1.5 text-xs text-warning">
                                    <TriangleAlert className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden />
                                    <span>{tx("סימן/ה \"כן\": ")}{r.flagged.join(" · ")}</span>
                                </p>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {/* on the page itself — inside a sheet or a modal that moves, a full screen would be cut to its size */}
            {open && createPortal(<SignFlow declarationId={open} onClose={() => { setOpen(null); load(); }} />, document.body)}
        </div>
    );
}
