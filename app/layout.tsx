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
  openGraph: {title: "Mochioosi wallet explorer", description: "Explore public wallet balances, activity and connections.", images: ["/ranges.webp"]},
  title: "Mochioosi — Solana, Bitcoin & Ethereum wallet explorer",
  icons: { icon: { url: "/mochi.svg", type: "image/svg+xml" } },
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
