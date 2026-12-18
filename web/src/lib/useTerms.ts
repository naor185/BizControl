"use client";

import { useEffect, useState } from "react";
import { apiFetch, getToken } from "@/lib/api";

import { tx } from "@/lib/i18n";
// The business's own words — "מניקוריסטית", "מטפל/ת", "מדריך/ה" instead of a hardcoded "אמן".
// They come from the server (its field's words with the owner's changes: GET /api/studio/upload/terms).
// Use them as labels and nouns only ("מניקוריסטית: דנה", `ביצועי ${staff_plural}`) — never inside a
// sentence whose verb has to agree in gender.
export type Terms = {
    staff: string; staff_plural: string;
    service: string; service_plural: string;
    client: string; client_plural: string;
    place: string;
    example_service?: string | null;   // a sample service from the field, for "לדוגמה: …" hints
    // the services' icons (lib/serviceIcons): the business's field helps pick them, and the business may hide them
    business_type?: string | null;
    show_service_icons?: boolean;
};

// Shown only for the moment before the server answers.
const LOADING: Terms = {
    staff: tx("נותן/ת שירות"), staff_plural: tx("נותני שירות"), service: tx("שירות"), service_plural: tx("שירותים"),
    client: tx("לקוח/ה"), client_plural: tx("לקוחות"), place: tx("עסק"),
};

let cached: { token: string | null; words: Promise<Terms> } | null = null;
const listeners = new Set<(t: Terms) => void>();

function load(): Promise<Terms> {
    const token = getToken();
    if (!cached || cached.token !== token) {
        const words = apiFetch<{ terms: Terms; example_service: string | null; business_type?: string; show_service_icons?: boolean }>("/api/studio/upload/terms")
            // the field's words in the user's language (lib/en.ts) — a word the owner wrote stays as written
            .then(r => ({ ...LOADING, ...Object.fromEntries(Object.entries(r.terms).map(([k, v]) => [k, typeof v === "string" ? tx(v) : v])),
                          example_service: r.example_service ? tx(r.example_service) : r.example_service,
                          business_type: r.business_type ?? null, show_service_icons: r.show_service_icons ?? true }))
            .catch(() => { cached = null; return LOADING; });
        cached = { token, words };
    }
    return cached.words;
}

// After the owner changes their field or words: every screen showing them updates.
export function refreshTerms(): void {
    cached = null;
    load().then(t => listeners.forEach(l => l(t)));
}

export function useTerms(): Terms {
    const [terms, setTerms] = useState<Terms>(LOADING);
    useEffect(() => {
        let alive = true;
        const update = (t: Terms) => { if (alive) setTerms(t); };
        listeners.add(update);
        load().then(update);
        return () => { alive = false; listeners.delete(update); };
    }, []);
    return terms;
}

// Fills the business's words into a fixed text: "{staff_plural}, תפקידים" → "מדריכים, תפקידים".
export function fillTerms(text: string, t: Terms): string {
    return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in t ? String(t[key as keyof Terms] ?? "") : whole));
}
