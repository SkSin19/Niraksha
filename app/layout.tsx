import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/shell";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NIRIKSHA · AT&C loss copilot",
  description:
    "Shows Odisha DISCOMs where each feeder loses energy and turns it into ranked, explainable inspection plans that recover more per visit.",
};

// Runs before first paint: applies the saved theme (dark by default) so there is no flash,
// and enables GSAP reveal styles only when motion is allowed. If scripts fail, a timer
// removes the reveal class so nothing stays hidden.
const BOOT_SCRIPT = `(function(){try{var d=document.documentElement;var t=localStorage.getItem("niriksha.theme");d.dataset.theme=t==="light"?"light":"dark";if(!matchMedia("(prefers-reduced-motion: reduce)").matches){d.classList.add("js-motion");window.__revealFallback=setTimeout(function(){d.classList.remove("js-motion")},6000)}}catch(e){}})();`;

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#050913" },
    { media: "(prefers-color-scheme: light)", color: "#f4f6fb" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <div className="app-backdrop" aria-hidden />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
