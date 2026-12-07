import type { Metadata, Viewport } from "next";
import { Inter_Tight, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { BRAND, SITE_URL, TAGLINE, X_HANDLE } from "@/lib/site";

// next/font downloads the fonts at build time and serves them from this site: no request to Google.
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const mono = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"] });

const DESCRIPTION =
  "A smart vault whose owner key is ML-DSA-65 (FIPS 204), verified on-chain by the contract. Capped AI-agent allowances and x402 payments. Live on testnet.";

const TITLE = `${BRAND}: ${TAGLINE}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: `%s · ${BRAND}` },
  description: DESCRIPTION,
  applicationName: BRAND,
  openGraph: { type: "website", siteName: BRAND, title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary", site: X_HANDLE, creator: X_HANDLE, title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: "#080808" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${interTight.variable} ${mono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Navbar />
        <main id="main" className="flex-1 pt-20 [&:has(>.home)]:pt-0">
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
