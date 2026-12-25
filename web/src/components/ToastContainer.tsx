"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { VIKI_TELLS, speaking } from "@/components/viki/vikiPrefs";
import { Bell, BellOff, MessageCircle, Target, UserPlus, X, type LucideIcon } from "lucide-react";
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

// a notification popping up (the bell's — BizControl 2.0, Phase 2): a white card, the type's icon in its meaning's colour
const TYPE_CONFIG: Record<string, { icon: LucideIcon; color: string }> = {
    new_member:    { icon: UserPlus,      color: "text-success" },
    new_lead:      { icon: Target,        color: "text-warning" },
    new_message:   { icon: MessageCircle, color: "text-info" },
    client_optout: { icon: BellOff,       color: "text-danger" },
    system:        { icon: Bell,          color: "text-ink-muted" },
};

const STORAGE_KEY = "biz_seen_notif_ids";
const TOAST_TTL_MS = 6000;

function loadSeen(): Set<string> {
    try {
        return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]") as string[]);
    } catch {
        return new Set();
    }
}

function saveSeen(seen: Set<string>) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...seen].slice(-200)));
    } catch {}
}

function ToastItem({
    notif,
    onDismiss,
}: {
    notif: Notif;
    onDismiss: () => void;
}) {
    const cfg = TYPE_CONFIG[notif.type] || TYPE_CONFIG.system;

    useEffect(() => {
        const t = setTimeout(onDismiss, TOAST_TTL_MS);
        return () => clearTimeout(t);
    }, []);

    return (
        <div role="status"
            className="animate-toast-in relative flex gap-3 items-start px-4 py-3 rounded-card border border-line bg-surface shadow-overlay cursor-pointer max-w-xs w-full"
            onClick={() => {
                if (notif.action_url) window.location.href = notif.action_url;
                onDismiss();
            }}
        >
            <cfg.icon className={`size-5 shrink-0 mt-0.5 ${cfg.color}`} aria-hidden />
            <div className="flex-1 min-w-0">
                <div className="font-bold text-small text-ink leading-tight">{notif.title}</div>
                {notif.body && (
                    <div className="text-caption text-ink-muted mt-0.5 line-clamp-2 leading-snug">{notif.body}</div>
                )}
            </div>
            <button type="button" aria-label={tx("סגירה")}
                onClick={e => { e.stopPropagation(); onDismiss(); }}
                className="-me-1 grid size-7 shrink-0 place-items-center rounded-control text-ink-subtle hover:bg-surface-muted hover:text-ink"
            >
                <X className="size-4" aria-hidden />
            </button>
        </div>
    );
}

export default function ToastContainer() {
    const [toasts, setToasts] = useState<Notif[]>([]);
    const seenRef = useRef<Set<string>>(new Set());
    const initializedRef = useRef(false);

    useEffect(() => {
        seenRef.current = loadSeen();
        initializedRef.current = true;
    }, []);

    useEffect(() => {
        async function poll() {
            if (!initializedRef.current) return;
            try {
                const data = await apiFetch<Notif[]>("/api/notifications?limit=20");
                // a new lead, a deposit report: ויקי tells those herself when she speaks here (components/viki); until she
                // has looked, they wait for the next round
                const viki = speaking();
                const fresh = data.filter(n => !n.is_read && !seenRef.current.has(n.id)
                    && !(VIKI_TELLS.includes(n.type) && viki === null));
                fresh.filter(n => VIKI_TELLS.includes(n.type) && viki === "on").forEach(n => seenRef.current.add(n.id));
                const shown = fresh.filter(n => !(VIKI_TELLS.includes(n.type) && viki === "on"));
                if (fresh.length > 0) {
                    fresh.forEach(n => seenRef.current.add(n.id));
                    saveSeen(seenRef.current);
                    if (shown.length) setToasts(prev => [...prev, ...shown].slice(-5));
                }
            } catch {}
        }

        // first poll after a short delay so localStorage can initialize
        const init = setTimeout(poll, 800);
        const interval = setInterval(poll, 30_000);
        return () => { clearTimeout(init); clearInterval(interval); };
    }, []);

    function dismiss(id: string) {
        setToasts(prev => prev.filter(n => n.id !== id));
    }

    if (toasts.length === 0) return null;

    return (
        <div className="fixed bottom-20 end-4 z-[200] flex flex-col-reverse gap-2 md:bottom-4">
            {toasts.map(n => (
                <ToastItem key={n.id} notif={n} onDismiss={() => dismiss(n.id)} />
            ))}
        </div>
    );
}
