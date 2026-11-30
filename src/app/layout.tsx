import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { messages } from "@/i18n";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

export const metadata: Metadata = {
  title: messages.app.name,
  description: messages.app.description,
  applicationName: messages.app.name,
  appleWebApp: { capable: true, title: messages.app.shortName, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#4f8a5b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="sr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
