import type { Metadata, Viewport } from "next";
import "./site.css";
import SiteHeader from "@/components/site/SiteHeader";
import SiteFooter from "@/components/site/SiteFooter";
import SiteGate, { GATE_SCRIPT } from "@/components/site/SiteGate";
import { SITE_URL } from "@/lib/site";

// The marketing site — www.biz-control.com for a visitor (T11 of the commercial plan; the owner, 2026-12-25: up before
// the first businesses join). Its own top and bottom, no app shell. The app itself is untouched: inside the native app,
// SiteGate preserves direct calendar entry; in a browser the marketing site remains visible.
export const metadata: Metadata = {
    metadataBase: new URL(SITE_URL),
    title: { default: "BizControl — ניהול עסק ופרסום ב־BizFind", template: "%s · BizControl" },
    description: "מערכת לניהול עסקי שירות: יומן ותורים, תזכורות בוואטסאפ, קופה, מועדון לקוחות וצוות — ועמוד עסק ב־BizFind שבו לקוחות מוצאים אותך. חודש ראשון חינם.",
    robots: { index: true, follow: true },
    openGraph: { type: "website", locale: "he_IL", siteName: "BizControl", images: [{ url: "/site/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image" },
};

// a website, not the app's screens: zooming stays on (accessibility), the bar colour is the site's ground
export const viewport: Viewport = {
    themeColor: "#f7f9f8",
    width: "device-width",
    initialScale: 1,
    maximumScale: 5,
    userScalable: true,
    viewportFit: "cover",
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="site" dir="rtl" lang="he">
            <script dangerouslySetInnerHTML={{ __html: GATE_SCRIPT }} />
            <SiteGate />
            <a href="#main" className="s-skip">דילוג לתוכן</a>
            <SiteHeader />
            <main id="main">{children}</main>
            <SiteFooter />
        </div>
    );
}
