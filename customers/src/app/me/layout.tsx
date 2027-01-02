import type { CSSProperties, ReactNode } from "react";
const customerTheme = {
    "--bf-bg":"#f3f8fb","--bf-bg-rgb":"243 248 251","--bf-surface":"#ffffff",
    "--bf-text":"#163244","--bf-text-rgb":"22 50 68","--bf-glass":"#ffffff",
    "--bf-glass-strong":"#e9f5fa","--bf-line":"#dae9ef","--bf-muted":"#5c7481",
    "--bf-faint":"#687f8d","--bf-accent":"#087ca7","--bf-accent-rgb":"8 124 167","--bf-on-accent":"#ffffff",
} as CSSProperties;
export default function CustomerAreaLayout({children}:{children:ReactNode}){
    return <div style={{...customerTheme,minHeight:"100vh",background:"var(--bf-bg)",color:"var(--bf-text)"}}>{children}</div>;
}
