import { cookies } from "next/headers";
import { ThemeProvider } from "@/components/theme";
import type { Metadata } from "next";
import { IBM_Plex_Mono, DM_Sans, Instrument_Serif } from "next/font/google";
import "./globals.css";

const sans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

const display = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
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

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = (await cookies()).get("mochioosi-theme")?.value === "dark" ? "dark" : "light";
  return (
    <html data-theme={theme} lang="en" className={`${sans.variable} ${mono.variable} ${display.variable}`}>
      <body><ThemeProvider initialTheme={theme}>{children}</ThemeProvider></body>
    </html>
  );
}
