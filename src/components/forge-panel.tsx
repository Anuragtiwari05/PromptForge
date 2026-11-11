"use client";

import { useCallback, useState } from "react";
import { ForgeFlow } from "@/components/flow/forge-flow";
import {
  ForgePreview,
  IDLE_VIEW,
  type ForgeView,
} from "@/components/forge-preview";
import { OutputConsole } from "@/components/output-console";
import { PetTrack, type StationStates } from "@/components/pet-track";
import { INTRO_TIMELINE } from "@/lib/motion";
import { useIntroAnimation } from "@/lib/use-motion";

/**
 * The forge panel. The PET track stays at rest until generation arrives in
 * Phase 3; the describe, clarify and choose-a-tool flow runs inside it. The
 * output console appears only while something is forging or has been forged,
 * which today is only the development preview.
 */
export function ForgePanel({ voiceMaxSeconds }: { voiceMaxSeconds: number }) {
  const [view, setView] = useState<ForgeView>(IDLE_VIEW);
  const panelRef = useIntroAnimation<HTMLElement>("rise", INTRO_TIMELINE.panel);

  const showOutput = view.forging || view.text.length > 0;

  // The real generation drives the PET track through this.
  const setStations = useCallback(
    (stations: StationStates) =>
      setView((current) => ({ ...current, stations })),
    [],
  );

  return (
    <section
      ref={panelRef}
      data-intro-item="rise"
      aria-label="Forge"
      className="flex flex-col gap-6 rounded-lg border border-line bg-surface p-4 sm:p-6"
    >
      <PetTrack stations={view.stations} />

      <ForgeFlow onStations={setStations} voiceMaxSeconds={voiceMaxSeconds} />

      {showOutput && <OutputConsole text={view.text} forging={view.forging} />}

      {process.env.NODE_ENV !== "production" && (
        <ForgePreview onChange={setView} />
      )}
    </section>
  );
}
