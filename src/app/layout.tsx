import "@openuidev/react-ui/defaults.css";
import type { Metadata } from "next";
import { Archivo_Black } from "next/font/google";
import "./globals.css";

/* Direction C (charred wheatpaste poster): Archivo Black is the heavy poster
   grotesque — the consistent stand-in for the mockup's Arial Black stack —
   over an Arial/Helvetica body stack, exactly as the mockup sets it.
   Self-hosted by next/font at build time. */
const archivoBlack = Archivo_Black({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-archivo-black",
});

export const metadata: Metadata = {
  title: "Bounty Radar — Burn the Chat",
  description:
    "Bounty Radar answers make.fun questions with live dashboard screens, not chat text: open bounties, your entries, and tracked rivals.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivoBlack.variable}>
      <body>{children}</body>
    </html>
  );
}
