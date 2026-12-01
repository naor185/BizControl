"use client";
// A city field that suggests Israel's cities as you type (the owner, 2026-12-01: "ready names for every city — not
// typing the whole city by yourself"). The list is the server's (GET /api/marketplace/cities, app/data/
// israel_cities.py) — the one the search box uses. A place not on the list can still be typed.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MapPin } from "lucide-react";
import { API } from "@/lib/api";

export default function CityInput({ value, onChange, style, placeholder = "התחילו להקליד — ראשון, תל אביב, חיפה…" }: {
    value: string;
    onChange: (city: string) => void;
    style?: CSSProperties;
    placeholder?: string;
}) {
    const [list, setList] = useState<string[]>([]);
    const [open, setOpen] = useState(false);
    const [hi, setHi] = useState(-1);
    const picked = useRef(value);

    useEffect(() => {
        const q = value.trim();
        if (!q || q === picked.current) { setList([]); return; }
        const t = setTimeout(() => {
            fetch(`${API}/api/marketplace/cities?q=${encodeURIComponent(q)}&limit=8`)
                .then(r => (r.ok ? r.json() : []))
                .then((names: string[]) => { setList(Array.isArray(names) ? names : []); setHi(-1); })
                .catch(() => setList([]));
        }, 150);
        return () => clearTimeout(t);
    }, [value]);

    const pick = (city: string) => { picked.current = city; onChange(city); setList([]); setOpen(false); };
    const shown = open && list.length > 0;

    return (
        <div style={{ position: "relative" }}>
            <input
                style={style} value={value} placeholder={placeholder} maxLength={60} autoComplete="off"
                role="combobox" aria-expanded={shown} aria-autocomplete="list"
                onChange={e => { picked.current = ""; onChange(e.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 150)}
                onKeyDown={e => {
                    if (!shown) return;
                    if (e.key === "ArrowDown") { e.preventDefault(); setHi(i => Math.min(list.length - 1, i + 1)); }
                    else if (e.key === "ArrowUp") { e.preventDefault(); setHi(i => Math.max(0, i - 1)); }
                    else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(list[hi]); }
                    else if (e.key === "Escape") setOpen(false);
                }}
            />
            {shown && (
                <div role="listbox" style={{
                    position: "absolute", top: "calc(100% + 4px)", insetInline: 0, zIndex: 20, background: "var(--bf-surface)",
                    border: "1px solid var(--bf-line)", borderRadius: 12, boxShadow: "0 12px 30px rgb(var(--bf-text-rgb) / .12)",
                    overflow: "hidden", maxHeight: 280, overflowY: "auto",
                }}>
                    {list.map((city, i) => (
                        <button key={city} type="button" role="option" aria-selected={i === hi}
                            onMouseDown={e => { e.preventDefault(); pick(city); }}
                            style={{
                                display: "flex", alignItems: "center", gap: "0.5rem", width: "100%", textAlign: "start",
                                padding: "0.7rem 1rem", border: "none", cursor: "pointer", fontSize: "0.95rem",
                                background: i === hi ? "var(--bf-glass-strong)" : "transparent", color: "var(--bf-text)",
                            }}>
                            <MapPin size={15} aria-hidden style={{ color: "var(--bf-muted)", flexShrink: 0 }} /> {city}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
