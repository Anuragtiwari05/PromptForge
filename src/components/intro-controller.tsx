"use client";

import { useEffect } from "react";
import { INTRO_STORAGE_KEY } from "@/lib/intro-script";
import { INTRO_TOTAL } from "@/lib/motion";
import { finishIntro, isIntroPlaying } from "@/lib/use-motion";

/**
 * Ends the page load sequence after its last animation finishes: removes the
 * start states and remembers that it played, so it runs once per visit.
 */
export function IntroController() {
  useEffect(() => {
    if (!isIntroPlaying()) return;
    const timer = window.setTimeout(
      () => {
        finishIntro();
        try {
          sessionStorage.setItem(INTRO_STORAGE_KEY, "1");
        } catch {
          // Storage is blocked. The sequence may replay on reload.
        }
      },
      (INTRO_TOTAL + 0.1) * 1000,
    );
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}
