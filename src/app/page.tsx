import { ForgePanel } from "@/components/forge-panel";
import { Hero } from "@/components/hero";
import { getServerEnv } from "@/env";

// The voice time limit comes from the server settings, so the page is not prebuilt.
export const dynamic = "force-dynamic";

export default function Home() {
  const { VOICE_MAX_SECONDS } = getServerEnv();
  return (
    <div className="flex flex-col gap-10 sm:gap-14">
      <Hero />
      <ForgePanel voiceMaxSeconds={VOICE_MAX_SECONDS} />
    </div>
  );
}
