import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";
import { ToastProvider } from "@/components/ui/toast";
import { QueryProvider } from "@/components/QueryProvider";
import OverflowDebugger from "@/components/OverflowDebugger";
import BackButtonHandler from "@/components/BackButtonHandler";
import AppLinkHandler from "@/components/AppLinkHandler";
import SteadyTaps from "@/components/SteadyTaps";
import type { CSSProperties } from "react";
import ThemeProvider from "@/components/ThemeProvider";
import PlatformThemeProvider from "@/components/PlatformThemeProvider";
import { platformThemeVars, serverPlatformTheme } from "@/lib/platformThemeVars";

export const metadata = {
  title: "BizControl",
  description: "Studio CRM",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BizControl",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
    shortcut: "/icons/icon-192.png",
  },
};

export const viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  // Required for env(safe-area-inset-*) to return real values instead of
  // silently falling back to 0 on every device with a notch/Dynamic Island/
  // home indicator — without this, the app's WebView renders full-screen
  // (edge-to-edge) but nothing in the CSS actually knows where the unsafe
  // zones are, so fixed headers/nav bars collide with the status bar and
  // home indicator on every iPhone.
  viewportFit: "cover",
  // Pinch-zoom was enabled (maximumScale: 5) on an app-like dashboard UI
  // (already configured as appleWebApp-capable, and now wrapped in a native
  // Capacitor shell) — native apps don't pinch-zoom their own chrome, and a
  // resize mid-gesture was crashing the whole page with an unhandled
  // client-side exception (almost certainly a chart/ResizeObserver-based
  // component choking on a transient zero/negative size during the pinch).
  // Disabling zoom removes the crash trigger entirely and matches how a
  // real app behaves.
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // the superadmin's colors in the page itself, from the first moment (lib/platformThemeVars)
  const theme = await serverPlatformTheme();
  return (
    <html lang="he" dir="rtl" style={(theme ? platformThemeVars(theme) : undefined) as CSSProperties | undefined} suppressHydrationWarning>
      <head>
        {/* Global platform fonts — the fixed 5-font set the superadmin's
            theme editor picks from (same set LandingPageTemplate already
            uses for per-studio landing pages), loaded once here so
            ThemeProvider only has to set --font-heading/--font-body,
            never inject a <link> itself. */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;900&family=Assistant:wght@400;500;600;700;800&family=Rubik:wght@400;700&family=M+PLUS+Rounded+1c:wght@400;700&family=Varela+Round&display=swap"
        />
      </head>
      <body>
        <QueryProvider>
          <LanguageProvider>
            <ToastProvider>
              <PlatformThemeProvider theme={theme}>
              <ThemeProvider />
              <BackButtonHandler />
              <AppLinkHandler />
              <SteadyTaps />
              {children}
              {process.env.NODE_ENV !== "production" && <OverflowDebugger />}
              </PlatformThemeProvider>
            </ToastProvider>
          </LanguageProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
