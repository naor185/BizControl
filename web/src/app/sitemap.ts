import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// The marketing site's pages (app/(site)) — the app's own screens are behind sign-in and not listed.
export default function sitemap(): MetadataRoute.Sitemap {
    const pages: [string, number][] = [["/", 1], ["/features", 0.9], ["/pricing", 0.9], ["/advertise", 0.8], ["/download", 0.6], ["/accessibility", 0.3]];
    return pages.map(([path, priority]) => ({ url: `${SITE_URL}${path === "/" ? "" : path}`, changeFrequency: "weekly", priority }));
}
