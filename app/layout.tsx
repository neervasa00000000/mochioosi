import type { Metadata } from "next";
import { IBM_Plex_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const sans = Schibsted_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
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

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
