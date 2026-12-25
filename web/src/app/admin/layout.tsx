import AfterMount from "@/components/AfterMount";
import SuperadminTwoFactorGate from "@/components/admin/SuperadminTwoFactorGate";

// The superadmin's screens speak the language the superadmin chose (lib/i18n tx) — drawn in the browser only, like the
// signed-in screens (RequireAuth), so the server's Hebrew first page never disagrees with an English one. Two-step
// sign-in is a must here (SuperadminTwoFactorGate — phase 0, S04).
export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return <AfterMount><SuperadminTwoFactorGate>{children}</SuperadminTwoFactorGate></AfterMount>;
}
