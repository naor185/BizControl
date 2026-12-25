"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { type SessionOut, describeDevice, formatSessionDate } from "@/lib/sessionFormat";
import { useBackButtonClose } from "@/lib/backButtonStack";

import { tx } from "@/lib/i18n";
// Owner/admin view of a staff member's active devices (require_roles(OWNER,
// ADMIN) enforced server-side on both endpoints — same as MySessionsSettings
// but scoped to another user, and revoking here force-logs-out that person's
// device instead of your own.
export default function StaffSessionsModal({ userId, userName, onClose }: { userId: string; userName: string; onClose: () => void }) {
    const [sessions, setSessions] = useState<SessionOut[]>([]);
    const [loading, setLoading] = useState(true);
    const [revokingId, setRevokingId] = useState<string | null>(null);

    useEffect(() => {
        apiFetch<SessionOut[]>(`/api/auth/users/${userId}/sessions`)
            .then(setSessions)
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [userId]);

    // No isOpen prop — the parent mounts this only while it should be shown.
    useBackButtonClose(true, onClose);

    const revoke = async (id: string) => {
        setRevokingId(id);
        try {
            await apiFetch(`/api/auth/users/${userId}/sessions/${id}`, { method: "DELETE" });
            setSessions(prev => prev.filter(s => s.id !== id));
        } catch {
            // leave the list as-is — the button just stops spinning
        } finally {
            setRevokingId(null);
        }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4 animate-in fade-in duration-200" onClick={onClose}>
            <div
                className="bg-white rounded-dialog w-full max-w-md shadow-overlay overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90dvh]"
                onClick={e => e.stopPropagation()}
            >
                <div className="bg-surface-muted border-b border-line p-5 flex items-center justify-between shrink-0">
                    <div>
                        <h3 className="text-xl font-bold text-ink">{tx("מכשירים מחוברים")}</h3>
                        <p className="text-sm text-ink-muted mt-0.5">{userName}</p>
                    </div>
                    <button onClick={onClose} className="text-ink-subtle hover:text-ink-muted p-2 hover:bg-white rounded-full transition-colors">✕</button>
                </div>

                <div className="p-6 space-y-2 overflow-y-auto">
                    {loading ? (
                        <p className="text-sm text-ink-subtle">{tx("טוען...")}</p>
                    ) : sessions.length === 0 ? (
                        <p className="text-sm text-ink-subtle">{tx("לא נמצאו מכשירים מחוברים")}</p>
                    ) : (
                        sessions.map(s => (
                            <div key={s.id} className="flex items-center justify-between gap-3 bg-surface-muted rounded-control px-4 py-3 border border-line">
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-ink">{describeDevice(s.user_agent)}</div>
                                    <div className="text-xs text-ink-subtle mt-0.5">
                                        {tx("מחובר מאז")} {formatSessionDate(s.session_started_at)}{tx(" · פעיל לאחרונה ")}{formatSessionDate(s.last_active_at)}
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => revoke(s.id)}
                                    disabled={revokingId === s.id}
                                    className="shrink-0 text-xs font-bold px-3 py-2 rounded-control border border-danger/25 text-danger hover:bg-danger-soft disabled:opacity-50 transition-colors"
                                >
                                    {revokingId === s.id ? "..." : tx("נתק מכשיר")}
                                </button>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
