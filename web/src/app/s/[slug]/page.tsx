"use client";

import { API_BASE, errorText } from "@/lib/api";
import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import LandingPageTemplate from "@/components/LandingPageTemplate";
import ArchivedNotice from "@/components/ArchivedNotice";
import { usePlatformTheme } from "@/lib/usePlatformTheme";

import { tx, speakBusiness, langHeader } from "@/lib/i18n";
import AfterMount from "@/components/AfterMount";
import { Search } from "lucide-react";
type LandingData = {
    studio_id: string;
    studio_name: string;
    theme_primary_color: string;
    theme_secondary_color: string;
    logo_filename: string | null;
    landing_page_active_template: number;
    landing_page_brand_color?: string | null;
    landing_page_title: string | null;
    landing_page_description: string | null;
    landing_page_bg_image: string | null;
    landing_page_title_font: string;
    landing_page_desc_font: string;
    landing_page_image_1: string | null;
    landing_page_image_2: string | null;
    landing_page_image_3: string | null;
    points_on_signup: number;
    club_open?: boolean;          // the club is in the business's plan
    locale?: string;              // the business's language — the page speaks it
};

function imgUrl(filename: string | null | undefined): string | null {
    if (!filename) return null;
    if (filename.startsWith("http")) return filename;
    return `${API_BASE}/uploads/${filename}`;
}

// in the browser only: the page speaks the business's language, which the server's first page doesn't know
export default function StudioLandingPage() {
    return <AfterMount><StudioLanding /></AfterMount>;
}

function StudioLanding() {
    const params = useParams();
    const searchParams = useSearchParams();
    const slug = params?.slug as string;
    const theme = usePlatformTheme();

    const [data, setData] = useState<LandingData | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [archived, setArchived] = useState(false);

    const [fullName, setFullName] = useState("");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [birthDate, setBirthDate] = useState("");
    const [marketingConsent, setMarketingConsent] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(false);
    const [alreadyMember, setAlreadyMember] = useState(false);
    const [joinedPoints, setJoinedPoints] = useState<number>(0);
    const [submitErr, setSubmitErr] = useState<string | null>(null);

    // the server straight from the browser, as every screen (lib/api) — the site's own /api detour reached the server
    // from Vercel's address, so every client joining from these pages counted as one visitor (core/limiter, 2026-11-07)
    const apiBase = API_BASE;

    // Capture UTM params on mount and persist them in sessionStorage
    // so they survive any internal navigation (e.g. template switching)
    useEffect(() => {
        const src = searchParams.get("utm_source") || searchParams.get("source");
        const cmp = searchParams.get("utm_campaign") || searchParams.get("campaign");
        const med = searchParams.get("utm_medium");
        if (src) sessionStorage.setItem("utm_source", src);
        if (cmp) sessionStorage.setItem("utm_campaign", cmp);
        if (med) sessionStorage.setItem("utm_medium", med);
    }, [searchParams]);

    useEffect(() => {
        if (!slug) return;
        fetch(`${apiBase}/api/public/landing/${slug}`)
            .then(res => {
                if (res.status === 410) setArchived(true);
                if (!res.ok) throw new Error("not found");
                return res.json();
            })
            .then((d: LandingData) => { speakBusiness(d.locale); setData(d); })
            .catch(() => setNotFound(true))
            .finally(() => setLoading(false));
    }, [slug, apiBase]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!data) return;
        if (birthDate) {
            const year = parseInt(birthDate.split("-")[0]);
            if (year < 1900 || year > new Date().getFullYear()) { setSubmitErr(tx("תאריך לידה לא תקין")); return; }
        }
        setSubmitting(true);
        setSubmitErr(null);
        try {
            const utmSource = sessionStorage.getItem("utm_source") || searchParams.get("utm_source") || searchParams.get("source") || null;
            const utmCampaign = sessionStorage.getItem("utm_campaign") || searchParams.get("utm_campaign") || searchParams.get("campaign") || null;
            const utmMedium = sessionStorage.getItem("utm_medium") || searchParams.get("utm_medium") || null;
            const res = await fetch(`${apiBase}/api/public/studio/${data.studio_id}/join`, {
                method: "POST",
                headers: { "Content-Type": "application/json", ...langHeader() },
                body: JSON.stringify({
                    full_name: fullName,
                    phone,
                    email: email || null,
                    birth_date: birthDate || null,
                    marketing_consent: marketingConsent,
                    utm_source: utmSource,
                    utm_campaign: utmCampaign,
                    utm_medium: utmMedium,
                }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(errorText(err?.detail, tx("שגיאה בהרשמה")));
            }
            const result = await res.json().catch(() => ({}));
            setJoinedPoints(result?.loyalty_points ?? 0);
            if (result?.already_member) {
                setAlreadyMember(true);
            } else {
                setSuccess(true);
            }
        } catch (e: unknown) {
            setSubmitErr((e as Error)?.message || tx("שגיאה בהרשמה, נסה שוב"));
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-canvas">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-ink-subtle" />
            </div>
        );
    }

    if (archived) return <ArchivedNotice />;

    if (notFound || !data) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-canvas">
                <div className="text-center space-y-4">
                    <Search className="mx-auto h-14 w-14 text-ink-subtle" aria-hidden />
                    <h1 className="text-2xl font-bold text-ink">{tx("העסק לא נמצא")}</h1>
                    <p className="text-ink-muted">{tx("הקישור לא תקין או שהעסק אינו פעיל")}</p>
                </div>
            </div>
        );
    }

    // the club is not in the business's plan — no join form (app/services/club.py)
    if (data.club_open === false) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-canvas px-4">
                <div className="text-center space-y-2 max-w-sm">
                    <h1 className="text-2xl font-bold text-ink">{data.studio_name}</h1>
                    <p className="text-ink-muted">{tx("מועדון הלקוחות של העסק לא פעיל כרגע.")}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen">
            <LandingPageTemplate
                themePrimary={data.landing_page_brand_color && /^#[0-9a-fA-F]{6}$/.test(data.landing_page_brand_color) ? data.landing_page_brand_color : theme.primary}
                themeSecondary={theme.secondary}
                logoUrl={imgUrl(data.logo_filename)}
                title={data.landing_page_title || ""}
                description={data.landing_page_description || ""}
                studioName={data.studio_name}
                templateId={1}
                bgImage={imgUrl(data.landing_page_bg_image)}
                titleFont={theme.heading_font}
                descFont={theme.body_font}
                galleryImages={[
                    imgUrl(data.landing_page_image_1),
                    imgUrl(data.landing_page_image_2),
                    imgUrl(data.landing_page_image_3),
                ]}
                isLive={true}
                fullName={fullName}
                phone={phone}
                email={email}
                birthDate={birthDate}
                setFullName={setFullName}
                setPhone={setPhone}
                setEmail={setEmail}
                setBirthDate={setBirthDate}
                onSubmit={handleSubmit}
                submitting={submitting}
                success={success}
                alreadyMember={alreadyMember}
                joinedPoints={joinedPoints}
                pointsOnSignup={data.points_on_signup ?? 0}
                submitErr={submitErr}
                marketingConsent={marketingConsent}
                setMarketingConsent={setMarketingConsent}
            />
        </div>
    );
}
