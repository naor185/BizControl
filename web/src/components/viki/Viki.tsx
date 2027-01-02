"use client";

import { useEffect, useState } from "react";
import { tx } from "@/lib/i18n";
import styles from "./VikiCharacter.module.css";

export type VikiPose = "idle" | "wave" | "talk" | "point" | "celebrate";

// The approved Viki character, cropped from the original marketing animation.
// The clip itself is silent: the guide still plays the existing step-specific narration.
export default function Viki({ size = 120, crop = "full", pose = "idle", still = false, className = "" }: {
    size?: number;
    crop?: "full" | "head";
    pose?: VikiPose;
    still?: boolean;
    className?: string;
}) {
    const [reduced, setReduced] = useState(true);
    useEffect(() => {
        const q = window.matchMedia("(prefers-reduced-motion: reduce)");
        const sync = () => setReduced(q.matches);
        sync(); q.addEventListener("change", sync);
        return () => q.removeEventListener("change", sync);
    }, []);
    const head = crop === "head";
    const realSize = { width: head ? size : Math.round(size * 120 / 170), height: size };
    const root = `/viki-character/${head ? "head" : "full"}`;
    return <span role="img" aria-label={tx("ויקי")} style={realSize}
        className={`${styles.character} ${head ? styles.head : styles.full} ${styles[pose]} ${className}`}>
        {still || reduced ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${root}.webp`} alt="" aria-hidden className={styles.media} />
        ) : <video src={`${root}.mp4`} poster={`${root}.webp`} muted autoPlay loop playsInline preload="none" aria-hidden className={styles.media} />}
    </span>;
}
