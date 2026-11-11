"use client";

import { CircleHelp, Mic, Square } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useState } from "react";
import { VoiceMeter } from "@/components/flow/voice-meter";
import { Button } from "@/components/ui/button";
import {
  loadVoiceLanguage,
  saveVoiceLanguage,
  VOICE_LANGUAGES,
  type VoiceLanguage,
} from "@/lib/voice/languages";
import { useVoiceInput, useVoiceSupport } from "@/lib/voice/use-voice-input";

export const UNSUPPORTED_TIP = "Voice input needs Chrome, Edge or Safari";

const selectClass =
  "h-11 rounded-md border border-line-strong bg-transparent px-3 text-base sm:h-10 sm:text-sm text-foreground transition-colors duration-150 hover:border-ink disabled:pointer-events-none disabled:opacity-60";

/**
 * The microphone, the language and everything that goes with them. In a browser
 * without speech recognition the microphone is not shown at all; a small help
 * mark explains why.
 */
export function VoiceControls({
  maxSeconds,
  disabled,
  onFinal,
}: {
  maxSeconds: number;
  disabled: boolean;
  /** Finished text, to be inserted where the cursor is. */
  onFinal: (text: string) => void;
}) {
  const support = useVoiceSupport();
  if (support === "unknown") return null;
  if (support === "no") return <Unsupported />;
  return (
    <Recorder maxSeconds={maxSeconds} disabled={disabled} onFinal={onFinal} />
  );
}

function Unsupported() {
  return (
    <div className="group relative w-fit">
      <span
        tabIndex={0}
        role="img"
        aria-label={UNSUPPORTED_TIP}
        aria-describedby="voice-unsupported"
        className="inline-flex size-9 items-center justify-center rounded-md text-dim transition-colors duration-150 hover:text-foreground"
      >
        <CircleHelp aria-hidden="true" className="size-5" />
      </span>
      <span
        id="voice-unsupported"
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden w-max max-w-64 rounded-md border border-line-strong bg-raised px-3 py-2 text-sm text-foreground group-focus-within:block group-hover:block"
      >
        {UNSUPPORTED_TIP}
      </span>
    </div>
  );
}

function Recorder({
  maxSeconds,
  disabled,
  onFinal,
}: {
  maxSeconds: number;
  disabled: boolean;
  onFinal: (text: string) => void;
}) {
  const reduced = useReducedMotion() ?? false;
  // Read once, after hydration: this component only mounts in the browser.
  const [lang, setLang] = useState<VoiceLanguage>(loadVoiceLanguage);
  const voice = useVoiceInput({ lang, maxSeconds, onFinal });

  const recording =
    voice.status === "starting" ||
    voice.status === "listening" ||
    voice.status === "stopping";
  const live = voice.status === "listening";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant={recording ? "default" : "outline"}
          aria-pressed={recording}
          disabled={disabled || voice.status === "stopping"}
          onClick={recording ? voice.stop : voice.start}
        >
          <Mic aria-hidden="true" />
          Voice
        </Button>

        {recording && (
          <Button
            type="button"
            variant="outline"
            onClick={voice.stop}
            disabled={voice.status === "stopping"}
          >
            <Square
              aria-hidden="true"
              className="size-3.5"
              fill="currentColor"
            />
            Stop recording
          </Button>
        )}

        <label htmlFor="voice-language" className="sr-only">
          Voice language
        </label>
        <select
          id="voice-language"
          value={lang}
          disabled={disabled || recording}
          onChange={(event) => {
            const next = event.target.value as VoiceLanguage;
            setLang(next);
            saveVoiceLanguage(next);
          }}
          className={selectClass}
        >
          {VOICE_LANGUAGES.map((language) => (
            <option key={language.code} value={language.code}>
              {language.label}
            </option>
          ))}
        </select>

        {live &&
          (reduced ? (
            <span className="inline-flex items-center gap-2 text-sm text-foreground">
              <span aria-hidden="true" className="size-2 rounded-full bg-ink" />
              Recording
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-sm text-foreground">
              <VoiceMeter />
              Recording
            </span>
          ))}
        {voice.countdown !== null && (
          <span className="text-sm text-foreground tabular-nums">
            Stops in {voice.countdown}s
          </span>
        )}
      </div>

      {live && (
        <p role="status" className="sr-only">
          Voice input is on
        </p>
      )}

      {recording && voice.interim.trim() && (
        <p
          data-testid="voice-interim"
          className="font-mono text-sm leading-relaxed text-dim"
        >
          {voice.interim}
        </p>
      )}

      {voice.errorMessage && (
        <p role="alert" className="text-sm text-fault">
          {voice.errorMessage}
        </p>
      )}

      <p className="text-sm text-muted-foreground">
        Speaking Hinglish or Bhojpuri? Choose Hindi. Voice is processed by your
        browser&apos;s speech service.
      </p>
    </div>
  );
}
