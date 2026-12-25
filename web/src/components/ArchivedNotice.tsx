import { Archive } from "lucide-react";

import { tx } from "@/lib/i18n";
// Shown on a studio's public pages while its subscription has lapsed (the API answers 410).
// The studio's data is untouched and the page opens again by itself once the studio renews.
export default function ArchivedNotice() {
    return (
        <div className="min-h-screen flex items-center justify-center bg-canvas p-6">
            <div className="text-center max-w-sm space-y-3">
                <div className="mx-auto h-14 w-14 rounded-card bg-white border border-line shadow-raised flex items-center justify-center">
                    <Archive className="h-7 w-7 text-ink-muted" />
                </div>
                <h1 className="text-xl font-bold text-ink">{tx("העסק אינו זמין להזמנות כרגע")}</h1>
                <p className="text-sm text-ink-muted leading-relaxed">{tx("האתר של העסק בארכיון. הוא יחזור לפעול ברגע שהעסק יחדש את המנוי.")}</p>
            </div>
        </div>
    );
}
