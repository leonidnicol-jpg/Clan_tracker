import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Germania_One } from "next/font/google";
import { Sky } from "./components/Sky";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Norse-style display font for headings, buttons and tabs.
const display = Germania_One({
  variable: "--font-display",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Clan Tracker",
  description: "War, CWL and Clan Capital performance for every clan member. Unofficial fan site.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable}`}>
      <body>
        <Sky />
        <header className="site-header">
          <Link href="/" className="logo">
            <span className="logo-shield" aria-hidden />
            Clan Tracker
          </Link>
          <span className="unofficial-tag">Unofficial fan site</span>
        </header>
        {children}
        <footer className="site-footer">
          {/* Required by Supercell's Fan Content Policy. Keep this on every page. */}
          <p className="disclaimer">
            <strong>This material is unofficial and is not endorsed by Supercell.</strong> For more information see
            Supercell&apos;s Fan Content Policy:{" "}
            <a href="https://www.supercell.com/fan-content-policy" target="_blank" rel="noopener noreferrer">
              www.supercell.com/fan-content-policy
            </a>
            .
          </p>
        </footer>
      </body>
    </html>
  );
}
