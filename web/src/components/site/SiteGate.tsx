"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isNativeApp } from "@/lib/platform";

// The marketing site is always visible in a regular browser, even with a saved
// session. Native app entry still goes directly to the calendar.
export const GATE_SCRIPT = `(function(){try{
var C=window.Capacitor,n=!!(C&&(typeof C.isNativePlatform==="function"?C.isNativePlatform():C.platform&&C.platform!=="web"));
if(n){document.documentElement.style.visibility="hidden";location.replace("/calendar")}
}catch(e){}})();`;

export default function SiteGate() {
    const router = useRouter();
    const pathname = usePathname();
    useEffect(() => {
        if (isNativeApp()) router.replace("/calendar");
    }, [router, pathname]);
    return null;
}
