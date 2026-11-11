"use client";

import { useEffect, useState } from "react";
import { meterBarHeights } from "@/lib/motion";

/**
 * A row of thin vertical bars that follow the microphone level. It reads the
 * level with the Web Audio API on its own audio stream. If that is not
 * available, it renders nothing, and voice input carries on without it.
 */
export function VoiceMeter() {
  const [level, setLevel] = useState(0);
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let frame = 0;

    const open = async () => {
      try {
        const Context =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!Context || !navigator.mediaDevices?.getUserMedia) {
          throw new Error("Web Audio is not available");
        }
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        context = new Context();
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        context.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        let last = 0;

        const read = (now: number) => {
          if (cancelled) return;
          if (now - last > 70) {
            last = now;
            analyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (const value of samples) {
              const centred = (value - 128) / 128;
              sum += centred * centred;
            }
            setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
          }
          frame = requestAnimationFrame(read);
        };
        frame = requestAnimationFrame(read);
      } catch {
        if (!cancelled) setAvailable(false);
      }
    };
    void open();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => {});
    };
  }, []);

  if (!available) return null;

  return (
    <span
      aria-hidden="true"
      data-testid="voice-meter"
      className="flex h-6 items-center gap-[3px]"
    >
      {meterBarHeights(level).map((height, index) => (
        <span
          key={index}
          className="w-[3px] rounded-full bg-ink transition-[height] duration-75 ease-out"
          style={{ height: `${Math.round(height * 100)}%` }}
        />
      ))}
    </span>
  );
}
