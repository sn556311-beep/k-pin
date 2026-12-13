import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const metadata: Metadata = {
  title: "K-Pin | Korean Place Search, Maps Links & IG to Naver Map",
  description:
    "Search Korean spots with English typos, paste Google Maps links, or drop IG screenshots to open them in Naver Map in one tap. No account required.",
  applicationName: "K-Pin",
  keywords: [
    "South Korea travel",
    "Naver Map English",
    "Google Maps to Naver Map",
    "Instagram to Naver Map",
    "Seoul travel utility",
    "K-Pin",
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#0E0E10",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh overflow-x-clip bg-[#0E0E10] text-[#F3F4F6]">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
