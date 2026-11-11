"use client";

import { DecodeWordmark } from "@/components/decode-wordmark";
import { INTRO_TIMELINE } from "@/lib/motion";
import { useIntroAnimation } from "@/lib/use-motion";

/** The big wordmark and the one plain line that says what the app does. */
export function Hero() {
  const lineRef = useIntroAnimation<HTMLParagraphElement>(
    "mask",
    INTRO_TIMELINE.description,
  );

  return (
    <div className="flex flex-col gap-5">
      <DecodeWordmark text="PromptForge" />
      {/* The wrapper clips the text so it rises from behind a mask. */}
      <div className="overflow-hidden">
        <p
          ref={lineRef}
          data-intro-item="mask"
          className="max-w-[44ch] text-headline text-muted-foreground"
        >
          Say your idea in any language. Get a prompt your AI tool understands.
        </p>
      </div>
    </div>
  );
}
