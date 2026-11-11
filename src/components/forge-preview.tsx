"use client";

import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { StationStates } from "@/components/pet-track";

export interface ForgeView {
  stations: StationStates;
  text: string;
  forging: boolean;
}

export const IDLE_VIEW: ForgeView = {
  stations: ["idle", "idle", "idle"],
  text: "",
  forging: false,
};

const PREVIEW_TEXT =
  "Development preview of the forging animation.\nNo prompt was generated and nothing was sent to an AI.";
const STATION_MS = 700;
const CHAR_MS = 22;

/**
 * DEVELOPMENT ONLY. Plays the forging animation (PET track fill, light beam,
 * streamed text) so it can be reviewed before the real forge exists. The
 * parent renders this only when NODE_ENV is not "production", so it is not
 * part of production builds.
 */
export function ForgePreview({
  onChange,
}: {
  onChange: (view: ForgeView) => void;
}) {
  const reduced = useReducedMotion() ?? false;
  const timers = useRef<number[]>([]);

  const clear = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  useEffect(() => clear, [clear]);

  const later = useCallback((ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms));
  }, []);

  const play = useCallback(() => {
    clear();

    if (reduced) {
      onChange({
        stations: ["done", "done", "done"],
        text: PREVIEW_TEXT,
        forging: false,
      });
      return;
    }

    onChange({
      stations: ["working", "idle", "idle"],
      text: "",
      forging: true,
    });
    later(STATION_MS, () =>
      onChange({
        stations: ["done", "working", "idle"],
        text: "",
        forging: true,
      }),
    );
    later(STATION_MS * 2, () =>
      onChange({
        stations: ["done", "done", "working"],
        text: "",
        forging: true,
      }),
    );
    later(STATION_MS * 3, () => {
      onChange({ stations: ["done", "done", "done"], text: "", forging: true });
      for (let i = 1; i <= PREVIEW_TEXT.length; i += 1) {
        later(i * CHAR_MS, () =>
          onChange({
            stations: ["done", "done", "done"],
            text: PREVIEW_TEXT.slice(0, i),
            forging: i < PREVIEW_TEXT.length,
          }),
        );
      }
    });
  }, [clear, later, onChange, reduced]);

  const reset = useCallback(() => {
    clear();
    onChange(IDLE_VIEW);
  }, [clear, onChange]);

  return (
    <div
      data-testid="forge-preview"
      className="flex flex-wrap items-center gap-2 border-t border-dashed border-line-strong pt-4"
    >
      <span className="mr-auto text-sm text-muted-foreground">
        Development only
      </span>
      <Button type="button" variant="outline" size="sm" onClick={play}>
        Preview forging
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={reset}>
        Reset
      </Button>
    </div>
  );
}
