"use client";

import { useState } from "react";
import { StepRail } from "@/components/step-rail";
import { Button } from "@/components/ui/button";

/**
 * The forge panel in its idle state: the Describe step is active and the
 * idea box accepts typing. Forging is not connected until Phase 1, so the
 * button stays disabled and says why.
 */
export function ForgePanel() {
  const [idea, setIdea] = useState("");

  return (
    <section aria-label="Forge" className="machined p-3 sm:p-4">
      <StepRail current="describe" />

      <form
        className="mt-4 flex flex-col gap-3"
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
          className="block w-full resize-y rounded-sm border border-line bg-background px-3 py-2.5 text-base leading-relaxed text-foreground shadow-[inset_0_1px_2px_var(--edge-shade)] placeholder:text-muted-foreground"
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p id="forge-status" className="text-sm text-muted-foreground">
            Prompt generation isn&apos;t connected yet.
          </p>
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
    </section>
  );
}
