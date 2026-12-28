"use client";
import AfterMount from "@/components/AfterMount";
import { useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { setToken } from "@/lib/api";

import { tx } from "@/lib/i18n";
const API = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

function AutoLoginInner() {
    const router = useRouter();
    const params = useSearchParams();
    const attemptedCode = useRef<string | null>(null);

    useEffect(() => {
        const code = params.get("code");
        const rawNext = params.get("next");
        // Only allow same-app relative paths — a bare "/x" — never an absolute
        // or protocol-relative URL, which could redirect off-site after login
        // (open-redirect phishing vector).
        const dest = rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/onboarding";

        if (!code) {
            router.replace("/login");
            return;
        }

        // A one-time exchange must not be repeated by React effect re-runs (including Strict Mode).
        if (attemptedCode.current === code) return;
        attemptedCode.current = code;

        // Exchange the one-time code for a real JWT — code never stays in history
        fetch(`${API}/api/auth/use-handoff`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
        })
            .then(r => r.ok ? r.json() : Promise.reject())
            .then(data => {
                // Now a real access+refresh pair (same as any other login
                // path) — this session persists the same way, not just for
                // as long as the access token itself lasts.
                setToken(data.access_token, data.refresh_token);
                localStorage.removeItem("biz_studio_token");
                router.replace(dest);
            })
            .catch(() => router.replace("/login"));
    }, [params, router]);

    return (
        <div style={{
            minHeight: "100vh", display: "flex", alignItems: "center",
            justifyContent: "center", background: "var(--surface-muted)",
            fontFamily: "system-ui, sans-serif", flexDirection: "column", gap: "1rem",
        }}>
            <div style={{
                width: 48, height: 48, borderRadius: "50%",
                border: "4px solid var(--line)", borderTopColor: "var(--primary)",
                animation: "spin 0.8s linear infinite",
            }} />
            <p style={{ color: "var(--foreground-muted)", fontSize: "0.9rem" }}>{tx("מתחבר לחשבון שלך...")}</p>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}

export default function AutoLoginPage() {
    return (
        <AfterMount><Suspense fallback={null}>
            <AutoLoginInner />
        </Suspense></AfterMount>
    );
}
