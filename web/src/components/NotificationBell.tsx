"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Bell, BellOff, CalendarDays, Target, TriangleAlert, UserPlus, X, type LucideIcon } from "lucide-react";
import { ICON_STROKE } from "@/lib/design";

import { tx } from "@/lib/i18n";
type Notif = {
    id: string;
    type: string;
    title: string;
    body: string;
    is_read: boolean;
    action_url?: string | null;
    created_at: string;
};

// each kind's icon in its meaning's colour (BizControl 2.0, Phase 2 — were emoji)
const TYPE_ICON: Record<string, { icon: LucideIcon; color: string }> = {
    new_member: { icon: UserPlus, color: "text-success" },
    new_lead: { icon: Target, color: "text-warning" },
    upcoming_appointment: { icon: CalendarDays, color: "text-info" },
    client_optout: { icon: BellOff, color: "text-danger" },
    message_failed: { icon: TriangleAlert, color: "text-danger" },
    system: { icon: Bell, color: "text-ink-muted" },
};

function timeAgo(dateStr: string): string {
    const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (diff < 60) return tx("עכשיו");
    if (diff < 3600) return tx("לפני {0} ד'", { 0: Math.floor(diff / 60) });
    if (diff < 86400) return tx("לפני {0} ש'", { 0: Math.floor(diff / 3600) });
    return tx("לפני {0} ימים", { 0: Math.floor(diff / 86400) });
}

export default function NotificationBell() {
    const [open, setOpen] = useState(false);
    const [notifs, setNotifs] = useState<Notif[]>([]);
    const [unread, setUnread] = useState(0);
    const ref = useRef<HTMLDivElement>(null);

    async function fetchCount() {
        try {
            const data = await apiFetch<{ count: number }>("/api/notifications/unread-count");
            setUnread(data.count);
        } catch {}
    }

    async function fetchAll() {
        try {
            const data = await apiFetch<Notif[]>("/api/notifications");
            setNotifs(data);
            setUnread(data.filter(n => !n.is_read).length);
        } catch {}
    }

    useEffect(() => {
        fetchCount();
        const interval = setInterval(fetchCount, 30_000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (open) fetchAll();
    }, [open]);

    useEffect(() => {
        function handleClick(e: MouseEvent) {
            if (ref.current && !ref.current.contains(e.target as Node)) {
                setOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClick);
        return () => document.removeEventListener("mousedown", handleClick);
    }, []);

    async function markRead(id: string) {
        await apiFetch(`/api/notifications/${id}/read`, { method: "POST" }).catch(() => {});
        setNotifs(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
        setUnread(prev => Math.max(0, prev - 1));
    }

    async function markAll() {
        await apiFetch("/api/notifications/read-all", { method: "POST" }).catch(() => {});
        setNotifs(prev => prev.map(n => ({ ...n, is_read: true })));
        setUnread(0);
    }

    async function remove(id: string) {
        await apiFetch(`/api/notifications/${id}`, { method: "DELETE" }).catch(() => {});
        setNotifs(prev => prev.filter(n => n.id !== id));
    }

    return (
        <div className="relative" ref={ref}>
            <button type="button"
                onClick={() => setOpen(o => !o)} aria-expanded={open}
                className="relative w-9 h-9 flex items-center justify-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
                title={tx("התראות")} aria-label={unread > 0 ? `${tx("התראות")} (${unread})` : tx("התראות")}
            >
                <Bell className="size-5" strokeWidth={ICON_STROKE} aria-hidden />
                {unread > 0 && (
                    <span className="absolute -top-0.5 -start-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-surface tabular-nums">
                        {unread > 9 ? "9+" : unread}
                    </span>
                )}
            </button>

            {open && (
                // Fixed + inset-x on mobile: an absolute dropdown anchored to
                // the bell button's own position can run off the right edge
                // of a narrow screen depending on where the icon sits in the
                // header, regardless of the dropdown's own width. Pinning it
                // to the viewport with side margins below sm: sidesteps that
                // entirely; sm: and up restores the original anchored dropdown.
                <div className="fixed inset-x-4 top-16 sm:absolute sm:inset-x-auto sm:end-0 sm:top-11 sm:w-80 bg-surface rounded-card shadow-overlay border border-line z-50 overflow-hidden">
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-line">
                        <span className="font-bold text-ink text-body">{tx("התראות")}</span>
                        {unread > 0 && (
                            <button type="button" onClick={markAll} className="text-small text-brand-text hover:underline font-semibold">
                                {tx("סמן הכל כנקרא")}
                            </button>
                        )}
                    </div>

                    {/* List */}
                    <div className="max-h-96 overflow-y-auto divide-y divide-line">
                        {notifs.length === 0 ? (
                            <div className="py-10 text-center text-ink-muted text-small">{tx("אין התראות")}</div>
                        ) : notifs.map(n => (
                            <div
                                key={n.id}
                                className={`flex gap-3 px-4 py-3 transition-colors ${n.is_read ? "bg-surface" : "bg-brand-soft"}`}
                            >
                                {(() => { const k = TYPE_ICON[n.type] || TYPE_ICON.system; return <k.icon className={`size-5 shrink-0 mt-0.5 ${k.color}`} strokeWidth={ICON_STROKE} aria-hidden />; })()}
                                <div
                                    className="flex-1 min-w-0 cursor-pointer"
                                    onClick={() => {
                                        if (!n.is_read) markRead(n.id);
                                        if (n.action_url) window.location.href = n.action_url;
                                    }}
                                >
                                    <div className={`text-small text-ink ${!n.is_read ? "font-bold" : "font-semibold"}`}>{n.title}</div>
                                    {n.body && <div className="text-caption text-ink-muted mt-0.5 truncate">{n.body}</div>}
                                    <div className="text-caption text-ink-subtle mt-1">{timeAgo(n.created_at)}</div>
                                </div>
                                <button type="button"
                                    onClick={() => remove(n.id)}
                                    className="grid size-7 shrink-0 place-items-center rounded-control text-ink-subtle hover:bg-surface-muted hover:text-ink transition-colors"
                                    title={tx("מחק")} aria-label={tx("מחק")}
                                >
                                    <X className="size-4" aria-hidden />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
