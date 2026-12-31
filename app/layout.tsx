import { cookies } from "next/headers";
import { ThemeProvider } from "@/components/theme";
import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const websiteFont = localFont({
  src: "../TEXT_STYLE/Bruno_Ace_SC/BrunoAceSC-Regular.ttf",
  weight: "400",
  style: "normal",
  variable: "--font-website",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://mochioosi.vercel.app"),
  alternates: {canonical: "/"},
  openGraph: {title: "Mochioosi wallet explorer", description: "Explore public wallet balances, activity and connections.", images: [{url: "/brand/logo.png", width: 1024, height: 1024, alt: "Mochioosi official fox logo"}]},
  title: "Mochioosi — Solana, Bitcoin & Ethereum wallet explorer",
  manifest: "/manifest.webmanifest",
  applicationName: "Mochioosi",
  twitter: { card: "summary", title: "Mochioosi wallet explorer", images: ["/brand/logo.png"] },
  appleWebApp: { capable: true, title: "Mochioosi", statusBarStyle: "default" },
  icons: {
    apple: { url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    shortcut: "/favicon.ico",
    icon: [
      { url: "/brand/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/favicon-48.png", sizes: "48x48", type: "image/png" },
    ],
  },
  description:
    "Explore Solana, Bitcoin and Ethereum wallet assets, trace transfers and inspect connected addresses with transparent on-chain evidence.",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = (await cookies()).get("mochioosi-theme")?.value === "dark" ? "dark" : "light";
  return (
    <html data-theme={theme} lang="en" className={websiteFont.variable}>
      <body><ThemeProvider initialTheme={theme}>{children}</ThemeProvider></body>
    </html>
  );
}
