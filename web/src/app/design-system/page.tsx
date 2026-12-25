import { notFound } from "next/navigation";
import Showcase from "./Showcase";

// The design system's showcase (BizControl 2.0 — DESIGN-SYSTEM.md): every component in every state, for the owner to
// approve and for the sandbox to photograph. An internal page — in production it is "not found".
export default function DesignSystemPage() {
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_DESIGN_SYSTEM_PAGE !== "1") notFound();
    return <Showcase />;
}
