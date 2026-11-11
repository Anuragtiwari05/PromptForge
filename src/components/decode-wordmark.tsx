"use client";

import { useEffect, useRef } from "react";
import { INTRO_TIMELINE } from "@/lib/motion";
import { isIntroPlaying } from "@/lib/use-motion";

const GLYPHS =
  "!<>-_\\/[]{}=+*^?#0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const FRAME_MS = 45;

function randomGlyph(): string {
  return GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
}

/**
 * The wordmark. On the first load of a visit it decodes from random
 * characters into the real letters, left to right, like a machine booting.
 * The real text is always in the DOM (for screen readers, search and the
 * no-script case); the scrambled text is a visual overlay.
 */
export function DecodeWordmark({ text }: { text: string }) {
  const realRef = useRef<HTMLSpanElement>(null);
  const overlayRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const real = realRef.current;
    const overlay = overlayRef.current;
    if (!real || !overlay || !isIntroPlaying()) return;

    const total = INTRO_TIMELINE.wordmark.duration * 1000;
    const delay = INTRO_TIMELINE.wordmark.delay * 1000;
    const length = text.length;
    let frame = 0;
    let lastDraw = 0;
    let start = 0;

    const scramble = (locked: number) =>
      Array.from(text, (char, index) =>
        index < locked || char === " " ? char : randomGlyph(),
      ).join("");

    // Show the scrambled text immediately, hide the real one underneath.
    real.style.color = "transparent";
    overlay.style.display = "block";
    overlay.textContent = scramble(0);
    const host = real.parentElement;
    if (host) host.style.opacity = "1";

    const tick = (now: number) => {
      if (start === 0) start = now + delay;
      const progress = Math.min(1, Math.max(0, (now - start) / total));
      if (progress >= 1) {
        real.style.color = "";
        overlay.style.display = "none";
        return;
      }
      if (now - lastDraw >= FRAME_MS) {
        lastDraw = now;
        overlay.textContent = scramble(Math.floor(progress * length));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      real.style.color = "";
      overlay.style.display = "none";
    };
  }, [text]);

  return (
    <h1
      data-intro-item="decode"
      className="relative inline-block text-display font-semibold whitespace-nowrap"
    >
      <span ref={realRef}>{text}</span>
      <span
        ref={overlayRef}
        aria-hidden="true"
        style={{ display: "none" }}
        className="pointer-events-none absolute top-0 left-0 whitespace-nowrap"
      />
    </h1>
  );
}
