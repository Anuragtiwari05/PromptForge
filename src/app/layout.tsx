import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { DotGrid } from "@/components/dot-grid";
import { IntroController } from "@/components/intro-controller";
import { MotionProvider } from "@/components/motion-provider";
import { SiteHeader } from "@/components/site-header";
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

export const metadata: Metadata = {
  title: "PromptForge",
  description:
    "Say your idea in any language. Get a prompt your AI tool understands.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
      className={`${geistSans.variable} ${geistMono.variable}`}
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
      </body>
    </html>
  );
}
