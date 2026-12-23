import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "mochioosi",
  description:
    "Explore Solana, Bitcoin and Ethereum wallet assets, trace transfers and inspect connected addresses with transparent on-chain evidence.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
