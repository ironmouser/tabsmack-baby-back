import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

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
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-dvh bg-[#F7F6F2] font-sans text-[#141416] antialiased">
        <div className="mx-auto min-h-dvh max-w-md px-4 py-6">{children}</div>
      </body>
    </html>
  );
}
