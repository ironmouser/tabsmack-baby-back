import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Script from "next/script";
import { LocaleProvider } from "@/components/LocaleProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster } from "@/components/ui/sonner";
import { resolveServerLocale } from "@/lib/i18n-server";
import { THEME_MODE_STORAGE_KEY } from "@/lib/theme";
import "./globals.css";

const themeInitScript = `(function(){try{var m=localStorage.getItem(${JSON.stringify(
  THEME_MODE_STORAGE_KEY
)});var r=m==="light"?"light":(m==="auto"?(new Date().getHours()>=6&&new Date().getHours()<18?"light":"dark"):"dark");var root=document.documentElement;root.classList.toggle("dark",r==="dark");var meta=document.querySelector('meta[name="theme-color"]');if(meta){meta.setAttribute("content",r==="dark"?"#0A0A0A":"#F8F7F5");}}catch(e){}})();`;

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "TabSmack: Split the Tab. Roast the Table.",
  description:
    "Mobile-first restaurant bill splitting with real-time comedic roasts for close-friend groups.",
  manifest: "/favicons/site.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/favicons/favicon.ico" },
      { url: "/favicons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicons/favicon-96x96.png", sizes: "96x96", type: "image/png" },
    ],
    apple: [
      { url: "/favicons/apple-touch-icon.png" },
      { url: "/favicons/apple-touch-icon-120x120.png", sizes: "120x120", type: "image/png" },
      { url: "/favicons/apple-touch-icon-152x152.png", sizes: "152x152", type: "image/png" },
      { url: "/favicons/apple-touch-icon-167x167.png", sizes: "167x167", type: "image/png" },
      { url: "/favicons/apple-touch-icon-180x180.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
    { media: "(prefers-color-scheme: light)", color: "#F8F7F5" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialLocale = await resolveServerLocale();
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";

  return (
    <html
      lang={initialLocale}
      className={`${inter.variable} dark bg-[#F8F7F5] dark:bg-[#0A0A0A]`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Oswald:wght@600;700&display=swap"
        />
        <meta
          name="impact-site-verification"
          content="dfb8d387-ddb1-4b71-973c-50198a409e9a"
          {...({ value: "dfb8d387-ddb1-4b71-973c-50198a409e9a" } as Record<
            string,
            string
          >)}
        />
      </head>
      <body
        suppressHydrationWarning
        className="m-0 min-h-dvh bg-[#F8F7F5] dark:bg-[#0A0A0A] font-sans text-[#18181B] dark:text-[#E4DFDB] antialiased"
      >
        {gaId && (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
window.gtag = function gtag(){window.dataLayer.push(arguments);};
window.gtag('js', new Date());
window.gtag('config', ${JSON.stringify(gaId)}, {
  send_page_view: true${process.env.NODE_ENV !== "production" ? ",\n  debug_mode: true" : ""}
});`}
            </Script>
          </>
        )}
        <ThemeProvider>
          <LocaleProvider initialLocale={initialLocale}>
            <div
              vaul-drawer-wrapper=""
              className="relative min-h-dvh bg-transparent"
            >
              <div className="relative z-10">{children}</div>
            </div>
          </LocaleProvider>
        </ThemeProvider>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
