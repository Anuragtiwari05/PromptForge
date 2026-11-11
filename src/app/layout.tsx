import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata, Viewport } from "next";
import {
  Geist,
  Geist_Mono,
  Noto_Sans_Bengali,
  Noto_Sans_Devanagari,
  Noto_Sans_Gujarati,
  Noto_Sans_Gurmukhi,
  Noto_Sans_Kannada,
  Noto_Sans_Malayalam,
  Noto_Sans_Tamil,
  Noto_Sans_Telugu,
} from "next/font/google";
import "./globals.css";
import { DotGrid } from "@/components/dot-grid";
import { IntroController } from "@/components/intro-controller";
import { MotionProvider } from "@/components/motion-provider";
import { SiteHeader } from "@/components/site-header";
import { SITE_DESCRIPTION, SITE_NAME } from "@/config/site";
import { INTRO_INIT_SCRIPT } from "@/lib/intro-script";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

// Interface and headings. Weight and letter spacing do the work in the
// wordmark and headlines (see text-display in globals.css).
const geistSans = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

// The idea console and the generated prompt.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

// Geist has no Indian-script glyphs. These Noto Sans fonts cover them, and are
// named after Geist in the font stack (see globals.css). Each family is split
// by Unicode range and not preloaded, so the browser downloads one only when a
// page actually shows that script. English-only visitors download none.
const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  variable: "--font-noto-devanagari",
  display: "swap",
  preload: false,
});
const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  variable: "--font-noto-tamil",
  display: "swap",
  preload: false,
});
const notoTelugu = Noto_Sans_Telugu({
  subsets: ["telugu"],
  variable: "--font-noto-telugu",
  display: "swap",
  preload: false,
});
const notoBengali = Noto_Sans_Bengali({
  subsets: ["bengali"],
  variable: "--font-noto-bengali",
  display: "swap",
  preload: false,
});
const notoGujarati = Noto_Sans_Gujarati({
  subsets: ["gujarati"],
  variable: "--font-noto-gujarati",
  display: "swap",
  preload: false,
});
const notoKannada = Noto_Sans_Kannada({
  subsets: ["kannada"],
  variable: "--font-noto-kannada",
  display: "swap",
  preload: false,
});
const notoMalayalam = Noto_Sans_Malayalam({
  subsets: ["malayalam"],
  variable: "--font-noto-malayalam",
  display: "swap",
  preload: false,
});
const notoGurmukhi = Noto_Sans_Gurmukhi({
  subsets: ["gurmukhi"],
  variable: "--font-noto-gurmukhi",
  display: "swap",
  preload: false,
});

const fontVariables = [
  geistSans,
  geistMono,
  notoDevanagari,
  notoTamil,
  notoTelugu,
  notoBengali,
  notoGujarati,
  notoKannada,
  notoMalayalam,
  notoGurmukhi,
]
  .map((font) => font.variable)
  .join(" ");

export const metadata: Metadata = {
  // Absolute URLs for the social preview image come from this. APP_URL is the real address in production.
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Let the page use the full screen on phones with a notch; the footer keeps clear of the home bar.
  viewportFit: "cover",
  colorScheme: "dark light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the inline scripts set data-theme and
    // data-intro before React hydrates, so those attributes are expected to
    // differ from the server HTML.
    <html
      lang="en"
      suppressHydrationWarning
      data-theme="dark"
      className={fontVariables}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INTRO_INIT_SCRIPT }} />
      </head>
      <body className="relative flex min-h-dvh flex-col">
        <MotionProvider>
          <DotGrid />
          <IntroController />
          <div className="relative z-10 flex flex-1 flex-col">
            <SiteHeader />
            <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10 sm:pb-24">
              {children}
            </main>
          </div>
        </MotionProvider>
        {/* Free on Vercel's Hobby plan. They only load on Vercel, so other hosts and local runs make no failing requests. */}
        {process.env.VERCEL && (
          <>
            <Analytics />
            <SpeedInsights />
          </>
        )}
      </body>
    </html>
  );
}
