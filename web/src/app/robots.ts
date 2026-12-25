import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Search engines read the marketing site; the screens that open only after sign-in, and the personal links
// (payment, receipts, health forms, unsubscribe, sign-in codes), are left out.
export default function robots(): MetadataRoute.Robots {
    return {
        rules: [{
            userAgent: "*",
            allow: "/",
            disallow: ["/admin", "/api", "/pay", "/receipt", "/health", "/optout", "/auto-login", "/set-password", "/clock"],
        }],
        sitemap: `${SITE_URL}/sitemap.xml`,
    };
}
