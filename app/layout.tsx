import type { Metadata, Viewport } from "next";
import { Alegreya, Atkinson_Hyperlegible_Next, Chakra_Petch } from "next/font/google";
import "./globals.css";

// A navigator's logbook with modern instruments: Alegreya (a literary serif
// with a written rhythm) for headings and the journal, Chakra Petch for
// numbers and readouts, Atkinson Hyperlegible for everything you read.
const display = Alegreya({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const instrument = Chakra_Petch({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-instrument", display: "swap" });
const body = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "Daily",
  description: "Your day at a glance.",
  applicationName: "Daily",
  appleWebApp: { capable: true, title: "Daily", statusBarStyle: "default" },
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e6ebe5" },
    { media: "(prefers-color-scheme: dark)", color: "#0a191e" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${instrument.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
