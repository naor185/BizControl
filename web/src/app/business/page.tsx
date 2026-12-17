"use client";

import { useState } from "react";
import { Briefcase, Search, X } from "lucide-react";
import AppShell from "@/components/AppShell";
import RequireAuth from "@/components/RequireAuth";
import BusinessAccordion, { ICON_STROKE } from "@/components/BusinessAccordion";
import { useLang } from "@/components/LanguageProvider";

// No PIN on the way in: only the owner and the managers reach this page (RequireAuth, and the server keeps the workers
// out of what's behind it) — the owner, 2026-10-15. The look — the owner's mockup (2026-12-17): the title and a search
// on one line, the tools in categories that open and close (components/BusinessAccordion), on the computer and the
// phone alike.
export default function BusinessPage() {
    const { tr } = useLang();
    const [query, setQuery] = useState("");

    return (
        <RequireAuth>
            <AppShell>
                <div className="min-h-full bg-[var(--background)] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
                    <div className="mx-auto max-w-[1400px] space-y-6">

                        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex items-center gap-4">
                                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-blue-50 ring-1 ring-blue-100">
                                    <Briefcase className="h-7 w-7 text-blue-600" strokeWidth={ICON_STROKE} aria-hidden />
                                </span>
                                <div className="min-w-0">
                                    <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--foreground)] text-balance">{tr("ניהול עסק")}</h1>
                                    <p className="mt-1 text-sm sm:text-base text-[var(--foreground-muted)]">
                                        {tr("כל הכלים לניהול, תפעול וצמיחה של העסק שלך במקום אחד")}
                                    </p>
                                </div>
                            </div>

                            <label className="flex h-12 w-full sm:w-80 lg:w-96 shrink-0 items-center gap-2 rounded-2xl border border-slate-200 bg-[var(--surface)] px-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15">
                                <Search className="h-5 w-5 shrink-0 text-[var(--foreground-muted)]" strokeWidth={ICON_STROKE} aria-hidden />
                                <input value={query} onChange={e => setQuery(e.target.value)} placeholder={tr("חיפוש בכלי הניהול...")}
                                    aria-label={tr("חיפוש בכלי הניהול...")} enterKeyHint="search"
                                    className="min-w-0 flex-1 bg-transparent text-base text-[var(--foreground)] outline-none placeholder:text-[var(--foreground-muted)]" />
                                {query && (
                                    <button type="button" onClick={() => setQuery("")} aria-label={tr("ניקוי החיפוש")}
                                        className="rounded-lg p-1 text-[var(--foreground-muted)] hover:text-[var(--foreground)]">
                                        <X className="h-4 w-4" strokeWidth={ICON_STROKE} aria-hidden />
                                    </button>
                                )}
                            </label>
                        </header>

                        <BusinessAccordion query={query} />
                    </div>
                </div>
            </AppShell>
        </RequireAuth>
    );
}
