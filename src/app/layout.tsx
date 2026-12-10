import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "AppGizi SPPG — Sistem Pencatatan, Perhitungan & Laporan Gizi",
  description:
    "Platform manajemen gizi multi-SPPG berbasis TKPI Kemenkes, DKBM, dan AKG Permenkes 28/2019 untuk perencanaan menu, pencatatan dapur, dan laporan periodik.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#0F5132",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${jakarta.variable} ${jetbrains.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-[#f7f8f5] text-[#14211b] overflow-x-hidden">{children}</body>
    </html>
  );
}
