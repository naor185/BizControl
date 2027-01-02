"use client";
import Link from "next/link";
import { imgUrl } from "@/lib/api";
import { CalendarDays, ChevronLeft, MapPin, Star } from "lucide-react";
import BusinessTypeIcon from "@/components/BusinessTypeIcon";
import { PortalAdminRemoveButton } from "@/components/PortalAdmin";
import styles from "../app/home.module.css";
export interface StudioCard {
    id: string; slug: string; name: string;
    business_type: string; business_type_label: string; business_type_icon: string; business_type_color: string;
    logo_url?: string; cover_url?: string; city?: string; description?: string;
    primary_color: string; self_booking_enabled: boolean; avg_rating?: number; review_count: number;
    is_claimed?: boolean;
}
export default function MarketplaceCard({s,onRemoved}:{s:StudioCard;onRemoved:()=>void}) {
    return <article className={styles.card}>
        <Link href={`/b/${s.slug}`} className={styles.cardLink}>
            <div className={styles.cover}>
                {s.cover_url?<img src={imgUrl(s.cover_url)} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display="none";}}/>:
                    <span className={styles.coverIcon}>{s.logo_url?<img src={imgUrl(s.logo_url)} alt="" loading="lazy"/>:<BusinessTypeIcon name={s.business_type_icon} size={52} strokeWidth={1.4}/>}</span>}
                {s.self_booking_enabled&&<span className={styles.bookingBadge}><CalendarDays size={14} aria-hidden/> קביעת תור אונליין</span>}
            </div>
            <div className={styles.cardInfo}><div className={styles.meta}><span>{s.business_type_label}</span>{s.is_claimed===false&&<span>לא מאומת</span>}{s.city&&<span><MapPin size={14} aria-hidden/>{s.city}</span>}</div>
                <h3>{s.name}</h3>{s.description&&<p>{s.description}</p>}
                <div className={styles.cardBottom}>
                    {s.avg_rating!=null&&s.review_count>0?<span className={styles.rating}><Star size={16} fill="#D5A02B" color="#A16B05" aria-hidden/><strong>{s.avg_rating.toFixed(1)}</strong><span>({s.review_count})</span></span>:<span/>}
                    <span className={styles.details}>לפרטי העסק <ChevronLeft size={17} aria-hidden/></span>
                </div>
            </div>
        </Link>
        <PortalAdminRemoveButton id={s.id} isClaimed={s.is_claimed!==false} name={s.name} onRemoved={onRemoved}/>
    </article>;
}