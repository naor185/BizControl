"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { API_BASE, getToken, tryRefresh } from "@/lib/api";

type Props = {
    clientId?: string | null;
    version?: string | null;
    name?: string | null;
    className?: string;
    style?: CSSProperties;
};
export default function ClientAvatar({ clientId, version, name, className = "", style }: Props) {
    const ref = useRef<HTMLSpanElement>(null);
    const [photo, setPhoto] = useState<{ key: string; src: string } | null>(null);
    const key = clientId && version ? `${clientId}:${version}` : "";
    useEffect(() => {
        if (!key || !clientId) return;
        const controller = new AbortController();
        let observer: IntersectionObserver | undefined;
        let objectUrl: string | undefined;
        const load = async () => {
            const fetchImage = () => fetch(`${API_BASE}/api/clients/${encodeURIComponent(clientId)}/avatar`, {
                headers: { Authorization: `Bearer ${getToken() || ""}` },
                cache: "no-store", signal: controller.signal,
            });
            try {
                let response = await fetchImage();
                if (response.status === 401 && await tryRefresh() === "ok" && !controller.signal.aborted) {
                    response = await fetchImage();
                }
                if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) return;
                const blob = await response.blob();
                if (controller.signal.aborted) return;
                objectUrl = URL.createObjectURL(blob);
                setPhoto({ key, src: objectUrl });
            } catch { /* no photo, a permission change or temporary network issue — initials still render */ }
        };
        if (ref.current && typeof IntersectionObserver !== "undefined") {
            observer = new IntersectionObserver(entries => {
                if (entries.some(e => e.isIntersecting)) {
                    observer?.disconnect();
                    void load();
                }
            });
            observer.observe(ref.current);
        } else void load();
        return () => {
            controller.abort();
            observer?.disconnect();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [key, clientId]);

    const words = (name || "?").trim().split(/\s+/).filter(Boolean);
    const initials = ((words[0]?.[0] || "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
    const src = photo?.key === key && key ? photo.src : null;
    return <span data-client-avatar ref={ref} aria-hidden className={`relative shrink-0 overflow-hidden rounded-full bg-surface-muted items-center justify-center font-bold text-ink-muted ${className}`} style={style}>
        {src ? <img alt="" src={src} className="absolute inset-0 size-full object-cover" onError={() => setPhoto(null)} /> : initials}
    </span>;
}
