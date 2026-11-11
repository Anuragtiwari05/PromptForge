import { Suspense } from "react";
import { ForgePanel } from "@/components/forge-panel";
import { Hero } from "@/components/hero";
import { QualityReport } from "@/components/report/quality-report";
import { getServerEnv } from "@/env";

// The voice time limit comes from the server settings, so the page is not prebuilt.
export const dynamic = "force-dynamic";

export default function Home() {
  const { VOICE_MAX_SECONDS } = getServerEnv();
  return (
    <div className="flex flex-col gap-10 sm:gap-14">
      <Hero />
      <ForgePanel voiceMaxSeconds={VOICE_MAX_SECONDS} />
      {/* Streams in after the page, so a slow database never delays the form. Nothing is drawn while it loads or when there is no run. */}
      <Suspense fallback={null}>
        <QualityReport />
      </Suspense>
    </div>
  );
}
