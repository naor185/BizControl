"use client";

import PickerBox from "@/components/ui/picker-box";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import RequireAuth from "@/components/RequireAuth";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import PasswordInput from "@/components/PasswordInput";

import { tx } from "@/lib/i18n";
import { CalendarDays, CircleCheck, Wrench } from "lucide-react";
type Step = 1 | 2 | 3 | 4;

const STEPS: { id: Step; label: string }[] = [
    { id: 1, label: tx("מפתחות Google") },
    { id: 2, label: tx("חיבור OAuth") },
    { id: 3, label: tx("שעות יומן") },
    { id: 4, label: tx("סיום") },
];

function Stepper({ current }: { current: Step }) {
    return (
        <div className="flex items-center mb-8">
            {STEPS.map((s, i) => (
                <div key={s.id} className="flex items-center flex-1 last:flex-none">
                    <div className="flex flex-col items-center">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold transition-all ${current > s.id ? "bg-brand text-on-brand" : current === s.id ? "bg-brand text-on-brand" : "bg-line text-ink-subtle"}`}>
                            {current > s.id ? "✓" : s.id}
                        </div>
                        <span className={`text-xs mt-1.5 whitespace-nowrap ${current === s.id ? "text-ink font-semibold" : "text-ink-subtle"}`}>{s.label}</span>
                    </div>
                    {i < STEPS.length - 1 && (
                        <div className={`h-0.5 flex-1 mx-3 mb-5 ${current > s.id ? "bg-brand" : "bg-line"}`} />
                    )}
                </div>
            ))}
        </div>
    );
}

export default function GoogleCalendarWizardPage() {
    const router = useRouter();
    const [step, setStep] = useState<Step>(1);
    const [clientId, setClientId] = useState("");
    const [clientSecret, setClientSecret] = useState("");
    const [refreshToken, setRefreshToken] = useState<string | null>(null);
    const [startHour, setStartHour] = useState("08:00");
    const [endHour, setEndHour] = useState("23:00");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const [savingHours, setSavingHours] = useState(false);

    useEffect(() => {
        apiFetch<Record<string, string>>("/api/studio/automation")
            .then(data => {
                setClientId(data.google_calendar_client_id || "");
                setClientSecret(data.google_calendar_client_secret || "");
                setRefreshToken(data.google_calendar_refresh_token || null);
                setStartHour(data.calendar_start_hour || "08:00");
                setEndHour(data.calendar_end_hour || "23:00");
                if (data.google_calendar_refresh_token) setStep(3);
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        const handleMessage = async (event: MessageEvent) => {
            if (event.data?.type === "GOOGLE_OAUTH_CODE") {
                const { code } = event.data;
                try {
                    const res = await apiFetch<{ status: string; message: string }>("/api/studio/google/exchange-token", {
                        method: "POST",
                        body: JSON.stringify({ code }),
                    });
                    if (res.status === "success") {
                        setRefreshToken("active");
                        setStep(3);
                    } else {
                        setErr(res.message);
                    }
                } catch (e: unknown) {
                    setErr((e as { message?: string })?.message || tx("שגיאה בהשלמת החיבור"));
                }
            }
        };
        window.addEventListener("message", handleMessage);
        return () => window.removeEventListener("message", handleMessage);
    }, []);

    const handleSaveCredentials = async () => {
        if (!clientId || !clientSecret) { setErr(tx("יש להזין Client ID ו-Client Secret")); return; }
        setSaving(true);
        setErr(null);
        try {
            await apiFetch("/api/studio/automation", {
                method: "PATCH",
                body: JSON.stringify({ google_calendar_client_id: clientId, google_calendar_client_secret: clientSecret }),
            });
            setStep(2);
        } catch (e: unknown) {
            setErr((e as { message?: string })?.message || tx("שגיאה בשמירה"));
        } finally {
            setSaving(false);
        }
    };

    const handleGoogleConnect = async () => {
        if (!clientId || !clientSecret) { setErr(tx("יש קודם לשמור את המפתחות")); return; }
        try {
            const res = await apiFetch<{ url: string }>("/api/studio/google/auth-url");
            const width = 500, height = 600;
            const left = window.screen.width / 2 - width / 2;
            const top = window.screen.height / 2 - height / 2;
            window.open(res.url, "GoogleOAuth", `width=${width},height=${height},top=${top},left=${left}`);
        } catch (e: unknown) {
            setErr((e as { message?: string })?.message || tx("שגיאה בפתיחת חיבור Google"));
        }
    };

    const handleDisconnect = async () => {
        if (!confirm(tx("האם לנתק את יומן Google?"))) return;
        try {
            await apiFetch("/api/studio/google/disconnect", { method: "POST" });
            setRefreshToken(null);
            setStep(2);
        } catch (e: unknown) {
            setErr((e as { message?: string })?.message || tx("שגיאה בניתוק"));
        }
    };

    const handleSaveHours = async () => {
        setSavingHours(true);
        setErr(null);
        try {
            await apiFetch("/api/studio/automation", {
                method: "PATCH",
                body: JSON.stringify({ calendar_start_hour: startHour, calendar_end_hour: endHour }),
            });
            setStep(4);
        } catch (e: unknown) {
            setErr((e as { message?: string })?.message || tx("שגיאה בשמירה"));
        } finally {
            setSavingHours(false);
        }
    };

    return (
        <RequireAuth>
            <AppShell title={tx("חיבור Google Calendar")}>
                <div className="max-w-2xl mx-auto pb-16">

                    <button onClick={() => router.push("/automation")} className="flex items-center gap-2 text-ink-muted hover:text-ink mb-6 transition-colors text-sm font-medium">
                        <span>→</span> {tx("חזרה להגדרות")}
                    </button>

                    <div className="mb-8">
                        <div className="w-14 h-14 rounded-card bg-brand-soft-strong flex items-center justify-center text-3xl mb-4"><CalendarDays className="h-8 w-8" aria-hidden /></div>
                        <h1 className="text-2xl font-bold text-ink">{tx("אשף חיבור Google Calendar")}</h1>
                        <p className="text-ink-muted mt-1">{tx("סנכרן תורים ופגישות ישירות ליומן Google שלך")}</p>
                    </div>

                    <Stepper current={step} />

                    {loading ? (
                        <div className="flex justify-center py-20">
                            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-ink-subtle" />
                        </div>
                    ) : (
                        <div className="bg-white rounded-card border border-line shadow-overlay shadow-slate-200/40 p-8">

                            {step === 1 && (
                                <div className="space-y-6">
                                    <div>
                                        <h2 className="text-xl font-bold text-ink mb-1">{tx("יצירת מפתחות Google OAuth")}</h2>
                                        <p className="text-sm text-ink-muted">{tx("יש ליצור פרויקט ב-Google Cloud ולהוציא מפתחות OAuth")}</p>
                                    </div>

                                    <div className="bg-brand-soft border border-brand/25 rounded-card p-5 space-y-3">
                                        <h4 className="font-bold text-brand-text flex items-center gap-2"><Wrench className="shrink-0 h-4 w-4" aria-hidden />{tx(" מדריך יצירת מפתחות:")}</h4>
                                        <ol className="space-y-2 text-sm text-brand-text list-decimal list-inside">
                                            <li>{tx("היכנס ל-")}<strong>console.cloud.google.com</strong></li>
                                            <li>{tx("צור פרויקט חדש (או בחר קיים)")}</li>
                                            <li>APIs &amp; Services → <strong>Enable APIs</strong>{tx(" → חפש ואפשר ")}<strong>Google Calendar API</strong></li>
                                            <li>APIs &amp; Services → <strong>Credentials</strong> → Create Credentials → <strong>OAuth 2.0 Client ID</strong></li>
                                            <li>{tx("סוג: ")}<strong>Web Application</strong></li>
                                            <li>{tx("Authorized redirect URI: הוסף את הכתובת שלמטה")}</li>
                                        </ol>
                                        <div className="bg-white rounded-control border border-brand/25 px-4 py-2">
                                            <p className="text-xs font-mono text-ink-muted break-all" dir="ltr">
                                                {process.env.NEXT_PUBLIC_API_BASE || "https://your-backend.railway.app"}/api/studio/google/callback
                                            </p>
                                        </div>
                                        <li className="text-sm text-brand-text list-none">{tx("7. העתק את ה-")}<strong>Client ID</strong>{tx(" וה-")}<strong>Client Secret</strong>{tx(" לשדות למטה")}</li>
                                    </div>

                                    <div className="space-y-4">
                                        <div className="space-y-1.5">
                                            <label className="block text-sm font-semibold text-ink">Google Client ID</label>
                                            <input type="text" dir="ltr" value={clientId} onChange={e => setClientId(e.target.value)} placeholder="123456789-xxxx.apps.googleusercontent.com" className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm font-mono outline-none focus:ring-2 focus:ring-brand-text" />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="block text-sm font-semibold text-ink">Google Client Secret</label>
                                            <PasswordInput dir="ltr" value={clientSecret} onChange={e => setClientSecret(e.target.value)} placeholder="GOCSPX-••••••••" className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm font-mono outline-none focus:ring-2 focus:ring-brand-text" />
                                        </div>
                                    </div>

                                    {err && <p className="text-danger text-sm bg-danger-soft border border-danger/25 rounded-control px-4 py-2">{err}</p>}

                                    <div className="flex justify-end pt-2">
                                        <button onClick={handleSaveCredentials} disabled={saving} className="bg-ink hover:bg-ink-muted text-white px-8 py-3 rounded-control font-bold transition-all disabled:opacity-50 flex items-center gap-2">
                                            {saving ? (
                                                <>
                                                    <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                                    {tx("שומר...")}
                                                </>
                                            ) : (
                                                <>{tx("שמור ועבור לחיבור ")}<span>←</span></>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {step === 2 && (
                                <div className="space-y-6">
                                    <div>
                                        <h2 className="text-xl font-bold text-ink mb-1">{tx("אישור גישה ל-Google Calendar")}</h2>
                                        <p className="text-sm text-ink-muted">{tx("לחץ על הכפתור ואשר את הגישה בחשבון Google שלך")}</p>
                                    </div>

                                    <div className="bg-surface-muted rounded-card border border-line p-6 text-center space-y-4">
                                        <CalendarDays className="mx-auto text-ink-subtle shrink-0 h-12 w-12" aria-hidden />
                                        <div>
                                            <p className="font-semibold text-ink mb-1">{tx("יפתח חלון Google לאישור")}</p>
                                            <p className="text-sm text-ink-muted">{tx("אחרי האישור, החלון ייסגר אוטומטית ותעבור לשלב הבא")}</p>
                                        </div>
                                        <button onClick={handleGoogleConnect} className="bg-white hover:bg-surface-muted border-2 border-line text-ink px-8 py-3 rounded-control font-bold transition-all flex items-center gap-3 mx-auto shadow-raised">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src="https://www.gstatic.com/images/branding/product/1x/calendar_2020q4_48dp.png" alt="Google Calendar" className="w-6 h-6" />
                                            {tx("התחבר עם Google")}
                                        </button>
                                    </div>

                                    {err && <p className="text-danger text-sm bg-danger-soft border border-danger/25 rounded-control px-4 py-2">{err}</p>}

                                    <div className="flex justify-between pt-2">
                                        <button onClick={() => setStep(1)} className="text-ink-muted hover:text-ink px-6 py-3 rounded-control font-medium transition-colors flex items-center gap-2">
                                            <span>→</span> {tx("חזרה")}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {step === 3 && (
                                <div className="space-y-6">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h2 className="text-xl font-bold text-ink mb-1">{tx("שעות פעילות היומן")}</h2>
                                            <p className="text-sm text-ink-muted">{tx("הגדר את שעות העבודה שיוצגו ביומן")}</p>
                                        </div>
                                        <div className="flex items-center gap-2 bg-success-soft text-success px-4 py-2 rounded-full font-bold text-sm">
                                            <span>✓</span> {tx("מחובר לגוגל")}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-6">
                                        <div className="space-y-1.5">
                                            <label className="block text-sm font-semibold text-ink">{tx("שעת פתיחה")}</label>
                                            <PickerBox type="time" label={tx("שעת פתיחה")} value={startHour} onChange={v => setStartHour(v)} className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text" />
                                        </div>
                                        <div className="space-y-1.5">
                                            <label className="block text-sm font-semibold text-ink">{tx("שעת סגירה")}</label>
                                            <PickerBox type="time" label={tx("שעת סגירה")} value={endHour} onChange={v => setEndHour(v)} className="w-full bg-surface-muted border border-line rounded-control px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-text" />
                                        </div>
                                    </div>

                                    <div className="bg-brand-soft border border-brand/25 rounded-card p-4">
                                        <p className="text-sm text-brand-text">{tx("תורים שנוצרים במערכת ייסנכרנו אוטומטית ליומן Google שלך בטווח שעות זה")}</p>
                                    </div>

                                    {err && <p className="text-danger text-sm bg-danger-soft border border-danger/25 rounded-control px-4 py-2">{err}</p>}

                                    <div className="flex justify-between items-center pt-2">
                                        <button onClick={handleDisconnect} className="text-danger hover:text-danger text-sm font-medium transition-colors px-4 py-2">
                                            {tx("נתק חיבור Google")}
                                        </button>
                                        <button onClick={handleSaveHours} disabled={savingHours} className="bg-ink hover:bg-ink-muted text-white px-8 py-3 rounded-control font-bold transition-all disabled:opacity-50 flex items-center gap-2">
                                            {savingHours ? (
                                                <>
                                                    <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                                    {tx("שומר...")}
                                                </>
                                            ) : (
                                                <>{tx("שמור וסיים ")}<span>←</span></>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {step === 4 && (
                                <div className="text-center py-8 space-y-6">
                                    <div className="w-20 h-20 bg-brand-soft-strong rounded-full flex items-center justify-center text-4xl mx-auto"><CircleCheck className="h-10 w-10" aria-hidden /></div>
                                    <div>
                                        <h2 className="text-2xl font-bold text-ink mb-2">{tx("Google Calendar מחובר!")}</h2>
                                        <p className="text-ink-muted">{tx("תורים יסונכרנו אוטומטית ליומן Google שלך")}</p>
                                    </div>
                                    <div className="bg-surface-muted rounded-card border border-line p-5 text-start">
                                        <h4 className="font-semibold text-ink mb-3">{tx("מה קורה עכשיו:")}</h4>
                                        <ul className="space-y-2 text-sm text-ink-muted">
                                            <li className="flex items-center gap-2"><span className="text-brand-text">✓</span>{tx(" תורים חדשים מופיעים ביומן Google שלך אוטומטית")}</li>
                                            <li className="flex items-center gap-2"><span className="text-brand-text">✓</span>{tx(" ביטולים ושינויים מתעדכנים בזמן אמת")}</li>
                                        </ul>
                                    </div>
                                    <button onClick={() => router.push("/automation")} className="bg-ink hover:bg-ink-muted text-white px-10 py-3 rounded-control font-bold transition-all">
                                        {tx("חזור להגדרות")}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </AppShell>
        </RequireAuth>
    );
}
