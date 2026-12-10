import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const plusJakarta = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-plus-jakarta",
  fallback: ["Arial", "Helvetica", "sans-serif"],
  adjustFontFallback: "Arial",
  preload: true,
});

export const metadata: Metadata = {
  title: "MediChannel · Lanka Care Hospital",
  description:
    "Book hospital appointments, follow your queue and consult with Lanka Care Hospital.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body>{children}</body>
    </html>
  );
}
