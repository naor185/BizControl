"use client";
// A city field that suggests Israel's cities as you type (the owner, 2026-12-01: "ready names for every city — not
// typing the whole city by yourself"). The list is the server's (GET /api/marketplace/cities, app/data/
// israel_cities.py), the same one BizFind's search and sign-up use. A place not on the list can still be typed.
import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { API_BASE } from "@/lib/api";
import { tx } from "@/lib/i18n";

export default function CityInput({ value, onChange, className, placeholder }: {
    value: string;
    onChange: (city: string) => void;
    className?: string;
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
            fetch(`${API_BASE}/api/marketplace/cities?q=${encodeURIComponent(q)}&limit=8`)
                .then(r => (r.ok ? r.json() : []))
                .then((names: string[]) => { setList(Array.isArray(names) ? names : []); setHi(-1); })
                .catch(() => setList([]));
        }, 150);
        return () => clearTimeout(t);
    }, [value]);

    const pick = (city: string) => { picked.current = city; onChange(city); setList([]); setOpen(false); };
    const shown = open && list.length > 0;

    return (
        <div className="relative">
            <input
                className={className} value={value} maxLength={60} autoComplete="off"
                placeholder={placeholder ?? tx("התחילו להקליד — ראשון, תל אביב, חיפה…")}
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
                <div role="listbox" className="absolute top-full mt-1 inset-x-0 z-20 bg-white border border-slate-200 rounded-xl shadow-lg overflow-y-auto max-h-72">
                    {list.map((city, i) => (
                        <button key={city} type="button" role="option" aria-selected={i === hi}
                            onMouseDown={e => { e.preventDefault(); pick(city); }}
                            className={`w-full flex items-center gap-2 text-start px-4 py-2.5 text-sm text-slate-700 hover:bg-violet-50 ${i === hi ? "bg-violet-50" : ""}`}>
                            <MapPin className="w-4 h-4 text-slate-400 shrink-0" aria-hidden /> {city}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
