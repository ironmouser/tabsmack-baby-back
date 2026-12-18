import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { LocaleProvider } from "@/components/LocaleProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Toaster } from "@/components/ui/sonner";
import { resolveServerLocale } from "@/lib/i18n-server";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "TabSmack: Split the Tab. Roast the Table.",
  description:
    "Mobile-first restaurant bill splitting with real-time AI comedic roasts for close-friend groups.",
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
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#231313" },
    { media: "(prefers-color-scheme: light)", color: "#FAF9F6" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialLocale = await resolveServerLocale();

  return (
    <html
      lang={initialLocale}
      className={`${inter.variable} dark bg-[#FAF9F6] dark:bg-[#231313]`}
      suppressHydrationWarning
    >
      <head>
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
        className="m-0 min-h-dvh bg-[#FAF9F6] dark:bg-[#000000] font-sans text-[#18181B] dark:text-[#E4DFDB] antialiased"
      >
        <ThemeProvider>
          <LocaleProvider initialLocale={initialLocale}>
            <div
              vaul-drawer-wrapper=""
              className="relative min-h-dvh bg-[#FAF9F6] dark:bg-[#000000]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[env(safe-area-inset-top)] bg-[#FAF9F6] dark:bg-[#231313]"
              />
              <div className="relative z-10">{children}</div>
            </div>
          </LocaleProvider>
        </ThemeProvider>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
