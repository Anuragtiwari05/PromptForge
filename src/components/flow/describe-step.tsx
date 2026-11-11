"use client";

import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useId, useRef, useState } from "react";
import { ConsoleSweep } from "@/components/flow/console-sweep";
import { ErrorNotice, type UiError } from "@/components/flow/error-notice";
import { StepHeading } from "@/components/flow/step-heading";
import { VoiceControls } from "@/components/flow/voice-controls";
import { Button } from "@/components/ui/button";
import { createTransition } from "@/lib/motion";
import {
  MAX_CONTEXT_CHARS,
  MAX_INPUT_CHARS,
  MIN_INPUT_CHARS,
} from "@/lib/session/schemas";
import { cn } from "@/lib/utils";

/** Example ideas. Clicking one fills the console. */
export const EXAMPLE_IDEAS = [
  { text: "mujhe ek expense tracker banana hai", lang: "hi-Latn" },
  { text: "Build a REST API for a library system", lang: "en" },
  { text: "मुझे एक टू-डू ऐप बनाना है", lang: "hi" },
  { text: "எனக்கு ஒரு ரெசிபி ஆப் வேண்டும்", lang: "ta" },
] as const;

/** Hints for what to paste into the context panel. They change the helper text only. */
const CONTEXT_HINTS = [
  {
    label: "Paste package.json",
    help: "Paste your package.json so the prompt matches your dependencies.",
  },
  {
    label: "Paste folder tree",
    help: "Paste your folder tree so the prompt matches your project layout.",
  },
  {
    label: "Paste error message",
    help: "Paste the full error message, including the stack trace if you have it.",
  },
] as const;

const DEFAULT_CONTEXT_HELP =
  "Paste anything that helps: code, a package.json, a folder tree or an error message.";

export function DescribeStep({
  idea,
  context,
  onIdeaChange,
  onContextChange,
  onSubmit,
  busy,
  error,
  headingRef,
  voiceMaxSeconds,
}: {
  voiceMaxSeconds: number;
  idea: string;
  context: string;
  onIdeaChange: (value: string) => void;
  onContextChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  error: UiError | null;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const reduced = useReducedMotion() ?? false;
  const ideaRef = useRef<HTMLTextAreaElement>(null);
  const contextRef = useRef<HTMLTextAreaElement>(null);
  const [contextOpen, setContextOpen] = useState(false);
  const [contextHelp, setContextHelp] = useState(DEFAULT_CONTEXT_HELP);
  const contextPanelId = useId();

  const ideaLength = idea.trim().length;
  const tooShort = ideaLength < MIN_INPUT_CHARS;
  const tooLong = idea.length > MAX_INPUT_CHARS;
  const contextTooLong = context.length > MAX_CONTEXT_CHARS;
  const canSubmit = !busy && !tooShort && !tooLong && !contextTooLong;

  /** Put finished speech where the cursor is, keeping the original script. */
  const insertSpeech = (spoken: string) => {
    const field = ideaRef.current;
    if (!field) return;
    const text = spoken.trim();
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const before = field.value.slice(0, start);
    const after = field.value.slice(end);
    const lead = before && !/\s$/.test(before) ? " " : "";
    const room = MAX_INPUT_CHARS - before.length - after.length - lead.length;
    if (room <= 0) return;
    const piece = text.slice(0, room);
    const tail = after && !/^\s/.test(after) ? " " : "";
    const caret = before.length + lead.length + piece.length;
    onIdeaChange(`${before}${lead}${piece}${tail}${after}`);
    requestAnimationFrame(() => field.setSelectionRange(caret, caret));
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      <StepHeading ref={headingRef} eyebrow="Step 1 of 4">
        Describe your idea
      </StepHeading>

      <div className="flex flex-col gap-2">
        <label htmlFor="idea" className="text-sm font-medium">
          Your idea
        </label>

        <div className="relative">
          {busy && <ConsoleSweep />}
          <textarea
            ref={ideaRef}
            id="idea"
            name="idea"
            rows={7}
            value={idea}
            readOnly={busy}
            aria-busy={busy}
            aria-describedby="idea-count"
            onChange={(event) => onIdeaChange(event.target.value)}
            placeholder="Describe what you want the AI to do, in English or any Indian language."
            className="console-input block w-full resize-y rounded-md border border-line bg-raised px-4 py-3.5 font-mono text-base leading-relaxed text-foreground transition-colors duration-150 outline-none placeholder:text-dim read-only:cursor-progress hover:border-line-strong focus:border-line-strong focus-visible:outline-none sm:text-[0.9375rem]"
          />
        </div>

        <VoiceControls
          maxSeconds={voiceMaxSeconds}
          disabled={busy}
          onFinal={insertSpeech}
        />

        <div className="flex items-center justify-between gap-3 text-sm">
          <p id="idea-count" className="text-muted-foreground">
            <span
              className={cn(
                (tooLong || (idea.length > 0 && tooShort)) && "text-fault",
              )}
            >
              {idea.length} / {MAX_INPUT_CHARS}
            </span>
            {idea.length > 0 && tooShort && (
              <span className="text-fault">
                {" "}
                · Write at least {MIN_INPUT_CHARS} characters.
              </span>
            )}
            {tooLong && (
              <span className="text-fault">
                {" "}
                · Keep it under {MAX_INPUT_CHARS} characters.
              </span>
            )}
          </p>
          {busy && (
            <p role="status" className="text-foreground">
              Reading your idea
            </p>
          )}
        </div>
      </div>

      <div
        role="group"
        aria-label="Example ideas"
        className="flex flex-wrap items-center gap-2"
      >
        <span className="text-sm text-muted-foreground">Try an example</span>
        {EXAMPLE_IDEAS.map((example) => (
          <button
            key={example.text}
            type="button"
            disabled={busy}
            lang={example.lang}
            onClick={() => {
              onIdeaChange(example.text);
              ideaRef.current?.focus();
            }}
            className="min-h-9 rounded-full border border-line-strong px-3.5 py-1 text-sm transition-[background-color,border-color,scale] duration-150 ease-out-expo hover:border-ink active:scale-95 disabled:pointer-events-none disabled:opacity-60"
          >
            {example.text}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          aria-expanded={contextOpen}
          aria-controls={contextPanelId}
          disabled={busy}
          onClick={() => setContextOpen((open) => !open)}
          className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
        >
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 transition-transform duration-150 ease-out-expo",
              contextOpen && "rotate-180",
            )}
          />
          {contextOpen ? "Hide context" : "Add context (optional)"}
        </button>

        <AnimatePresence initial={false}>
          {contextOpen && (
            <motion.div
              id={contextPanelId}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={createTransition(reduced, "base", "out")}
              className="overflow-hidden"
            >
              <div className="flex flex-col gap-3 pb-1">
                <div
                  role="group"
                  aria-label="What to paste"
                  className="flex flex-wrap gap-2"
                >
                  {CONTEXT_HINTS.map((hint) => (
                    <button
                      key={hint.label}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setContextHelp(hint.help);
                        contextRef.current?.focus();
                      }}
                      className="min-h-9 rounded-full border border-line-strong px-3.5 py-1 text-sm transition-[background-color,border-color,scale] duration-150 ease-out-expo hover:border-ink active:scale-95 disabled:pointer-events-none disabled:opacity-60"
                    >
                      {hint.label}
                    </button>
                  ))}
                </div>
                <label htmlFor="context" className="text-sm font-medium">
                  Context
                </label>
                <textarea
                  ref={contextRef}
                  id="context"
                  name="context"
                  rows={6}
                  value={context}
                  readOnly={busy}
                  aria-describedby="context-help context-count"
                  onChange={(event) => onContextChange(event.target.value)}
                  className="console-input block w-full resize-y rounded-md border border-line bg-raised px-4 py-3.5 font-mono text-base leading-relaxed text-foreground transition-colors duration-150 outline-none placeholder:text-dim hover:border-line-strong focus:border-line-strong focus-visible:outline-none sm:text-[0.875rem]"
                />
                <p id="context-help" className="text-sm text-muted-foreground">
                  {contextHelp}
                </p>
                <p
                  id="context-count"
                  className={cn(
                    "text-sm text-muted-foreground",
                    contextTooLong && "text-fault",
                  )}
                >
                  {context.length} / {MAX_CONTEXT_CHARS}
                  {contextTooLong && " · Keep the context shorter."}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {error && (
        <ErrorNotice error={error} onRetry={canSubmit ? onSubmit : undefined} />
      )}

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={!canSubmit}
          className="w-full sm:w-auto"
        >
          Continue
        </Button>
      </div>
    </form>
  );
}
