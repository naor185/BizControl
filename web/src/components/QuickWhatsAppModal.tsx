"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useBackButtonClose } from "@/lib/backButtonStack";

import { tx } from "@/lib/i18n";
import { CircleCheck } from "lucide-react";
type Client = {
    id: string;
    full_name: string;
    phone: string | null;
    is_walk_in?: boolean;
};

export default function QuickWhatsAppModal({ onClose }: { onClose: () => void }) {
    const [search, setSearch] = useState("");
    const [clients, setClients] = useState<Client[]>([]);
    const [selected, setSelected] = useState<Client | null>(null);
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [body, setBody] = useState("");
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [searching, setSearching] = useState(false);
    const searchRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setTimeout(() => searchRef.current?.focus(), 100);
    }, []);

    // Search server-side (debounced) — GET /api/clients defaults to the 50
    // most-recently-created clients, so filtering that capped list client-side
    // silently missed anyone outside the first 50 (e.g. older clients).
    useEffect(() => {
        if (!search.trim()) { setClients([]); setSearching(false); return; }
        setSearching(true);
        const t = setTimeout(() => {
            apiFetch<Client[]>(`/api/clients?q=${encodeURIComponent(search.trim())}&limit=20`)
                .then(setClients)
                .catch(() => setClients([]))
                .finally(() => setSearching(false));
        }, 250);
        return () => clearTimeout(t);
    }, [search]);

    // No isOpen prop — the parent mounts this only while it should be shown.
    useBackButtonClose(true, onClose);

    const filtered = clients.filter(c => !c.is_walk_in && c.phone).slice(0, 8);

    const handleSend = async () => {
        if (!selected || !body.trim()) return;
        setSending(true);
        setError(null);
        try {
            await apiFetch("/api/messages/quick-send", {
                method: "POST",
                body: JSON.stringify({ client_id: selected.id, body: body.trim() }),
            });
            setSent(true);
            setTimeout(onClose, 1800);
        } catch (e: any) {
            setError(e?.message || tx("שגיאה בשליחה"));
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/50 backdrop-blur-sm p-4" onClick={onClose}>
            <div
                className="bg-white rounded-card shadow-overlay w-full max-w-md p-6 space-y-4"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-ink">{tx("שלח הודעת וואטסאפ")}</h2>
                    <button onClick={onClose} className="text-ink-subtle hover:text-ink text-2xl leading-none">&times;</button>
                </div>

                {sent ? (
                    <div className="text-center py-6 space-y-2">
                        <CircleCheck className="mx-auto text-ink-subtle shrink-0 h-10 w-10" aria-hidden />
                        <div className="font-semibold text-ink">{tx("ההודעה נשלחה בהצלחה!")}</div>
                        <div className="text-sm text-ink-muted">{selected?.full_name} · {selected?.phone}</div>
                    </div>
                ) : (
                    <>
                        {/* Client search */}
                        <div>
                            <label className="block text-sm font-semibold text-ink mb-1.5">{tx("לקוח")}</label>
                            {selected ? (
                                <div className="flex items-center gap-3 bg-success-soft border border-success/25 rounded-control px-4 py-2.5">
                                    <div className="flex-1 min-w-0">
                                        <div className="font-semibold text-ink text-sm">{selected.full_name}</div>
                                        <div className="text-xs text-ink-muted" dir="ltr">{selected.phone}</div>
                                    </div>
                                    <button
                                        onClick={() => { setSelected(null); setSearch(""); setTimeout(() => searchRef.current?.focus(), 50); }}
                                        className="text-ink-subtle hover:text-danger text-lg font-bold"
                                    >
                                        &times;
                                    </button>
                                </div>
                            ) : (
                                <div className="relative">
                                    <input
                                        ref={searchRef}
                                        type="text"
                                        placeholder={tx("חפש לפי שם או טלפון...")}
                                        value={search}
                                        onChange={e => { setSearch(e.target.value); setDropdownOpen(true); }}
                                        onFocus={() => setDropdownOpen(true)}
                                        onBlur={() => setTimeout(() => setDropdownOpen(false), 150)}
                                        className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 outline-none focus:ring-2 focus:ring-brand-text text-sm"
                                    />
                                    {dropdownOpen && search.length > 0 && (
                                        <div className="absolute z-10 w-full mt-1 bg-white border border-line rounded-control shadow-overlay max-h-48 overflow-y-auto">
                                            {searching ? (
                                                <div className="px-4 py-3 text-sm text-ink-subtle text-center">{tx("מחפש...")}</div>
                                            ) : filtered.length > 0 ? filtered.map(c => (
                                                <div
                                                    key={c.id}
                                                    onMouseDown={() => { setSelected(c); setSearch(""); setDropdownOpen(false); }}
                                                    className="px-4 py-2.5 hover:bg-surface-muted cursor-pointer border-b border-line last:border-0"
                                                >
                                                    <div className="font-semibold text-ink text-sm leading-tight">{c.full_name}</div>
                                                    <div className="text-xs text-ink-muted leading-tight mt-0.5 tabular-nums"><span dir="ltr">{c.phone}</span></div>
                                                </div>
                                            )) : (
                                                <div className="px-4 py-3 text-sm text-ink-subtle text-center">{tx("לא נמצאו לקוחות")}</div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Message body */}
                        <div>
                            <label className="block text-sm font-semibold text-ink mb-1.5">{tx("הודעה")}</label>
                            <textarea
                                rows={4}
                                placeholder={tx("כתוב את ההודעה כאן...")}
                                value={body}
                                onChange={e => setBody(e.target.value)}
                                className="w-full bg-surface-muted border border-line rounded-control px-4 py-3 outline-none focus:ring-2 focus:ring-brand-text text-sm resize-none"
                            />
                            <div className="text-xs text-ink-subtle text-end mt-0.5">{body.length}{tx(" תווים")}</div>
                        </div>

                        {error && <div className="text-sm text-danger bg-danger-soft rounded-control px-4 py-2">{error}</div>}

                        {/* Actions */}
                        <div className="flex gap-3">
                            <button
                                onClick={handleSend}
                                disabled={!selected || !body.trim() || sending}
                                className="flex-1 py-2.5 bg-success text-white text-sm font-bold rounded-control hover:bg-success/90 transition disabled:opacity-40"
                            >
                                {sending ? tx("שולח...") : tx("שלח בוואטסאפ")}
                            </button>
                            <button
                                onClick={onClose}
                                className="px-5 py-2.5 text-sm font-semibold text-ink-muted border border-line rounded-control hover:bg-surface-muted transition"
                            >
                                {tx("סגור")}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
