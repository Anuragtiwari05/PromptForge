"use client";

import { useEffect, useRef } from "react";

/**
 * Fine dot grid behind the page. A spotlight follows the mouse and brightens
 * nearby dots. The spotlight is hidden on touch devices and with reduced
 * motion (see globals.css), and no listeners are attached in those cases.
 */
export function DotGrid() {
  const spotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const spot = spotRef.current;
    if (!spot) return;

    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reduced.matches) return;

    let frame = 0;
    let x = 0;
    let y = 0;

    const paint = () => {
      frame = 0;
      spot.style.setProperty("--mx", `${x}px`);
      spot.style.setProperty("--my", `${y}px`);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      x = event.clientX;
      y = event.clientY;
      spot.dataset.active = "true";
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      spot.dataset.active = "false";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0">
      <div className="dot-grid absolute inset-0" />
      <div
        ref={spotRef}
        data-active="false"
        className="dot-spot absolute inset-0"
      />
    </div>
  );
}
