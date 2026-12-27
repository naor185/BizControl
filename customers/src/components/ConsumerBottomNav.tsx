"use client";
import { usePathname } from "next/navigation";
import { Home, Search, ClipboardList, Building2 } from "lucide-react";
export default function ConsumerBottomNav(){
    const path=usePathname();
    if(path?.startsWith("/studio/")||path==="/for-business/register"||path==="/verify-email")return null;
    return <nav className="bottom-nav">
        <a href="/"><Home size={20}/><span>ראשי</span></a>
        <a href="/explore"><Search size={20}/><span>חיפוש</span></a>
        <a href="/me"><ClipboardList size={20}/><span>התורים שלי</span></a>
        <a href="/for-business"><Building2 size={20}/><span>לעסקים</span></a>
    </nav>;
}
