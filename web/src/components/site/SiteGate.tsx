"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isNativeApp } from "@/lib/platform";

// Who sees the marketing site. It is for a visitor in a browser; the app stays the app:
//   - inside the native app (the App Store app loads www.biz-control.com) → every site page goes to the calendar, as "/"
//     always did — and no prices or purchase ever show in the app (Apple, rule 3.1);
//   - signed in (a token in this browser) and opening "/" → the calendar, as before. Other site pages stay open to
//     them (a signed-in owner may want to read the prices).
// The calendar's own sign-in check (RequireAuth) takes it from there, as it always has.
//
// Two halves: GATE_SCRIPT runs in the page before anything paints (no flash of the site in the app), and SiteGate does
// the same after a move inside the site (a link — no new page load, so the script doesn't run again).
export const GATE_SCRIPT = `(function(){try{
var C=window.Capacitor,n=!!(C&&(typeof C.isNativePlatform==="function"?C.isNativePlatform():C.platform&&C.platform!=="web"));
var t=false;try{t=!!localStorage.getItem("bizcontrol_token")}catch(e){}
if(n||(t&&location.pathname==="/")){document.documentElement.style.visibility="hidden";location.replace("/calendar")}
}catch(e){}})();`;

export default function SiteGate() {
    const router = useRouter();
    const pathname = usePathname();
    useEffect(() => {
        let signedIn = false;
        try { signedIn = !!localStorage.getItem("bizcontrol_token"); } catch { /* storage off — a visitor */ }
        if (isNativeApp() || (signedIn && pathname === "/")) router.replace("/calendar");
    }, [router, pathname]);
    return null;
}
