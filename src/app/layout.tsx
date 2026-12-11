import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Geist } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "TabSmack — Split the Tab. Roast the Table.",
  description:
    "Mobile-first restaurant bill splitting with real-time AI comedic roasts for close-friend groups.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn(inter.variable, jetbrainsMono.variable, "font-sans", geist.variable)}>
      <body className="min-h-dvh bg-[#F7F6F2] font-sans text-[#141416] antialiased">
        <div
          vaul-drawer-wrapper=""
          className="mx-auto min-h-dvh max-w-md bg-[#F7F6F2] px-4 py-6"
        >
          {children}
        </div>
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
