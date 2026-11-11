"use client";

import { Mic } from "lucide-react";
import { useState } from "react";
import {
  ForgePreview,
  IDLE_VIEW,
  type ForgeView,
} from "@/components/forge-preview";
import { OutputConsole } from "@/components/output-console";
import { PetTrack } from "@/components/pet-track";
import { Button } from "@/components/ui/button";
import { INTRO_TIMELINE } from "@/lib/motion";
import { useIntroAnimation } from "@/lib/use-motion";

/**
 * The forge panel, idle. The PET track is at rest, the idea console accepts
 * typing, and forging is not connected until a later phase, so the Forge
 * prompt button stays disabled and says why. The output console appears only
 * while something is forging or has been forged.
 */
export function ForgePanel() {
  const [idea, setIdea] = useState("");
  const [view, setView] = useState<ForgeView>(IDLE_VIEW);
  const panelRef = useIntroAnimation<HTMLElement>("rise", INTRO_TIMELINE.panel);

  const showOutput = view.forging || view.text.length > 0;

  return (
    <section
      ref={panelRef}
      data-intro-item="rise"
      aria-label="Forge"
      className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-4 sm:p-6"
    >
      <PetTrack stations={view.stations} />

      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => event.preventDefault()}
      >
        <label htmlFor="idea" className="text-sm font-medium">
          Your idea
        </label>
        <textarea
          id="idea"
          name="idea"
          rows={7}
          value={idea}
          onChange={(event) => setIdea(event.target.value)}
          placeholder="Describe what you want the AI to do, in English or any Indian language."
          className="console-input block w-full resize-y rounded-md border border-line bg-raised px-4 py-3.5 font-mono text-[0.9375rem] leading-relaxed text-foreground transition-colors duration-150 outline-none placeholder:text-dim hover:border-line-strong focus:border-line-strong focus-visible:outline-none"
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled
              aria-label="Voice input"
              aria-describedby="forge-status"
            >
              <Mic aria-hidden="true" />
            </Button>
            <p id="forge-status" className="text-sm text-muted-foreground">
              Voice input and prompt generation aren&apos;t connected yet.
            </p>
          </div>
          <Button
            type="submit"
            disabled
            aria-describedby="forge-status"
            className="w-full sm:w-auto"
          >
            Forge prompt
          </Button>
        </div>
      </form>

      {showOutput && <OutputConsole text={view.text} forging={view.forging} />}

      {process.env.NODE_ENV !== "production" && (
        <ForgePreview onChange={setView} />
      )}
    </section>
  );
}
