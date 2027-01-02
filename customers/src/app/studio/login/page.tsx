"use client";

import { useEffect, useRef, useState } from "react";
import { API } from "@/lib/api";
import { BIZCONTROL_URL } from "@/lib/sites";
import { getStudioToken, setStudioToken } from "@/lib/handoff";
import { setPortalAdminToken } from "@/components/PortalAdmin";

// Keep old business sign-in links working, without presenting a second form.
// A code is passed only as a fragment, removed before exchange, and is
// consumed by the existing authenticated one-time handoff service.
export default function StudioLoginPage() {
    const attempted = useRef(false);
    const [failed, setFailed] = useState(false);
    const centralLogin = BIZCONTROL_URL + "/login";
    useEffect(() => {
        if (attempted.current) return;
        attempted.current = true;
        const params = new URLSearchParams(window.location.hash.slice(1));
        const code = params.get("handoff");
        const portalAdmin = params.get("portal_admin") === "1";
        if (!code) {
            window.location.replace(getStudioToken() ? "/studio/dashboard" : centralLogin);
            return;
        }
        window.history.replaceState(null, "", window.location.pathname);
        fetch(API + "/api/auth/use-handoff", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
        }).then(async response => {
            if (!response.ok) throw new Error("handoff");
            const data = await response.json();
            if (typeof data.access_token !== "string" || !data.access_token) throw new Error("handoff");
            if (portalAdmin) {
                if (data.refresh_token != null) throw new Error("admin scope");
                const check = await fetch(API + "/api/admin/portal-listings/access", { headers: { Authorization: "Bearer " + data.access_token }, cache: "no-store" });
                if (!check.ok) throw new Error("admin");
                const capability = await check.json();
                if (!capability.allowed || !capability.scoped) throw new Error("admin scope");
                setPortalAdminToken(data.access_token);
                window.location.replace("/");
                return;
            }
            setStudioToken(data.access_token);
            window.location.replace("/studio/dashboard");
        }).catch(() => setFailed(true));
    }, [centralLogin]);

    return <main dir="rtl" style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:24,color:"var(--bf-text)"}}>
        <div style={{maxWidth:380,textAlign:"center",display:"grid",gap:16}}>
            <img src="/logo.png" alt="BizFind" style={{width:92,margin:"0 auto"}} />
            {failed ? <><p role="alert">לא ניתן היה להשלים את הכניסה. אפשר לנסות שוב.</p><a href={centralLogin}>חזרה להתחברות</a></> : <p role="status">מעבירים אותך לכניסה המתאימה לעסק שלך…</p>}
        </div>
    </main>;
}
