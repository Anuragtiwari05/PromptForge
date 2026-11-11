"use client";

import { Check, Copy, Download, Square } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ErrorNotice } from "@/components/flow/error-notice";
import { StepHeading } from "@/components/flow/step-heading";
import { PetCards } from "@/components/forge/pet-cards";
import { ScorePanel } from "@/components/forge/score-panel";
import { useGeneration } from "@/components/forge/use-generation";
import { OutputConsole } from "@/components/output-console";
import { IDLE_STATIONS, type StationStates } from "@/components/pet-track";
import { Button } from "@/components/ui/button";
import { TARGETS, type Pet, type Target } from "@/lib/forge/schemas";
import { TARGET_INFO, type SessionView } from "@/lib/session/schemas";
import { cn } from "@/lib/utils";

const DONE: StationStates = ["done", "done", "done"];
const SOURCE_LABEL = {
  generated: "Generated",
  refined: "Refined",
  edited: "Edited PET",
  reforged: "Re-forged",
} as const;

const selectClass =
  "h-10 rounded-md border border-line-strong bg-transparent px-3 text-sm text-foreground transition-colors duration-150 hover:border-ink disabled:pointer-events-none disabled:opacity-60";

/**
 * Everything after "Forge prompt": the PET cards, the streaming prompt, the
 * score and the controls to improve it (apply a suggestion, type a change, edit
 * the PET, re-forge for another tool, switch versions, copy, download).
 */
export function GenerateView({
  session,
  token,
  autoStart,
  onSession,
  onStations,
  headingRef,
}: {
  session: SessionView;
  token: string;
  /** Start generating as soon as this view appears (the visitor just pressed Forge). */
  autoStart: boolean;
  onSession: (session: SessionView) => void;
  onStations?: (stations: StationStates) => void;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const reduced = useReducedMotion() ?? false;
  const {
    state: gen,
    start,
    stop,
    retry,
    rescore,
  } = useGeneration({ session, token, onSession });
  const base = `/api/sessions/${session.id}`;

  const versions = gen.liveVersions ?? session.versions;
  const pet = gen.livePet ?? session.pet;
  // A version the visitor picked. It stops applying when a newer version arrives,
  // so a fresh refine or re-forge always shows its own result.
  const [pinned, setPinned] = useState<{ number: number; of: number } | null>(
    null,
  );
  const pinnedNumber =
    pinned && pinned.of === versions.length ? pinned.number : null;
  const viewing =
    versions.find((v) => v.number === pinnedNumber) ?? versions.at(-1) ?? null;

  const [change, setChange] = useState("");
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const started = useRef(false);

  // The visitor just pressed Forge: start once.
  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true;
      void start(`${base}/generate`);
    }
  }, [autoStart, base, start]);

  // PET track: node by node as the breakdown arrives, or all done when resuming.
  useEffect(() => {
    if (!onStations) return;
    if (gen.stage === "pet") onStations(["working", "idle", "idle"]);
  }, [gen.stage, onStations]);

  useEffect(() => {
    if (!onStations || gen.petEvents === 0) return;
    if (reduced) {
      onStations(DONE);
      return;
    }
    const steps: StationStates[] = [
      ["done", "working", "idle"],
      ["done", "done", "working"],
      DONE,
    ];
    onStations(steps[0]);
    const timers = steps
      .slice(1)
      .map((step, i) => setTimeout(() => onStations(step), (i + 1) * 350));
    return () => timers.forEach(clearTimeout);
  }, [gen.petEvents, onStations, reduced]);

  useEffect(() => {
    if (onStations && session.versions.length > 0 && gen.petEvents === 0)
      onStations(DONE);
    return () => onStations?.(IDLE_STATIONS);
    // Only on mount and unmount: the track belongs to this view while it is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = gen.running;
  const forging = gen.running && gen.stage !== "score";
  const showLive = gen.streaming || gen.partial;
  const consoleText = showLive ? gen.text : (viewing?.content ?? "");
  const interrupted =
    session.status === "generating" && !gen.running && versions.length === 0;
  const scoring = gen.running && gen.stage === "score";
  const hasVersion = viewing !== null;

  const view = (number: number) => {
    setPinned({ number, of: versions.length });
  };

  const refine = (instruction: string) =>
    start(`${base}/refine`, { instruction, baseVersion: viewing?.number });
  const rebuild = (edited: Pet) =>
    start(`${base}/refine`, { pet: edited, baseVersion: viewing?.number });
  const reforge = (target: Target) =>
    start(`${base}/reforge`, { target, baseVersion: viewing?.number });

  const copy = async () => {
    if (!viewing) return;
    try {
      await navigator.clipboard.writeText(viewing.content);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2000);
  };

  const download = () => {
    if (!viewing) return;
    const blob = new Blob([viewing.content], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `promptforge-v${viewing.number}-${viewing.target}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeading ref={headingRef} eyebrow="Result">
        {forging || (!hasVersion && gen.running)
          ? "Forging your prompt"
          : "Your prompt"}
      </StepHeading>

      {interrupted && (
        <ErrorNotice
          error={{
            message: "The last forge was interrupted before it finished.",
            retryable: true,
          }}
          onRetry={() => void start(`${base}/generate`)}
        />
      )}

      {pet && (
        <PetCards
          // A new PET (a new generation or an edit that was rebuilt) starts fresh drafts.
          key={JSON.stringify(pet)}
          pet={pet}
          reveal={gen.petEvents > 0}
          busy={busy}
          onRebuild={(edited) => void rebuild(edited)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Versions"
              className="flex flex-wrap items-center gap-1.5"
            >
              {versions.map((v) => (
                <button
                  key={v.number}
                  type="button"
                  aria-pressed={viewing?.number === v.number && !showLive}
                  title={`${SOURCE_LABEL[v.source]} for ${TARGET_INFO[v.target].name}`}
                  disabled={busy}
                  onClick={() => view(v.number)}
                  className={cn(
                    "min-h-9 rounded-full border px-3.5 text-sm transition-[background-color,border-color,color] duration-150 ease-out-expo disabled:pointer-events-none",
                    viewing?.number === v.number && !showLive
                      ? "border-ink bg-ink text-background"
                      : "border-line-strong hover:border-ink",
                  )}
                >
                  v{v.number}
                </button>
              ))}
              {viewing && !showLive && (
                <span className="pl-1 text-sm text-muted-foreground">
                  {SOURCE_LABEL[viewing.source]} for{" "}
                  {TARGET_INFO[viewing.target].name}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {gen.running && gen.stage !== "score" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={stop}
                >
                  <Square
                    aria-hidden="true"
                    className="size-3.5"
                    fill="currentColor"
                  />
                  Stop
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasVersion || busy}
                onClick={() => void copy()}
              >
                {copied === "done" ? (
                  <Check
                    aria-hidden="true"
                    className="size-4"
                    strokeWidth={3}
                  />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                {copied === "done"
                  ? "Copied"
                  : copied === "failed"
                    ? "Couldn't copy"
                    : "Copy"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasVersion || busy}
                onClick={download}
              >
                <Download aria-hidden="true" className="size-4" />
                Download .md
              </Button>
            </div>
          </div>
          <p role="status" className="sr-only">
            {copied === "done" ? "Copied to clipboard" : ""}
          </p>

          <OutputConsole text={consoleText} forging={forging} />

          {gen.error && (
            <ErrorNotice
              error={gen.error}
              onRetry={gen.error.retryable ? retry : undefined}
            />
          )}
          {gen.partial && (
            <p className="text-sm text-muted-foreground">
              The text above is partial and wasn&apos;t saved.
            </p>
          )}

          {hasVersion && (
            <div className="flex flex-col gap-4">
              <form
                className="flex flex-col gap-2 sm:flex-row"
                onSubmit={(event) => {
                  event.preventDefault();
                  const instruction = change.trim();
                  if (instruction && !busy) {
                    void refine(instruction);
                    setChange("");
                  }
                }}
              >
                <label htmlFor="change" className="sr-only">
                  Ask for a change
                </label>
                <input
                  id="change"
                  type="text"
                  value={change}
                  maxLength={500}
                  disabled={busy}
                  onChange={(event) => setChange(event.target.value)}
                  placeholder="Make it shorter, or Add testing requirements"
                  className="console-input h-11 min-w-0 flex-1 rounded-md border border-line bg-raised px-4 text-sm text-foreground transition-colors duration-150 outline-none placeholder:text-dim hover:border-line-strong focus:border-line-strong disabled:opacity-60"
                />
                <Button
                  type="submit"
                  variant="outline"
                  disabled={busy || change.trim().length === 0}
                >
                  Apply change
                </Button>
              </form>

              <div className="flex items-center gap-3">
                <label htmlFor="tool" className="text-sm text-muted-foreground">
                  Re-forge for
                </label>
                <select
                  id="tool"
                  value={viewing?.target}
                  disabled={busy}
                  onChange={(event) =>
                    void reforge(event.target.value as Target)
                  }
                  className={selectClass}
                >
                  {TARGETS.map((target) => (
                    <option key={target} value={target}>
                      {TARGET_INFO[target].name}
                    </option>
                  ))}
                </select>
                <span className="text-sm text-muted-foreground">
                  Same breakdown, no new questions.
                </span>
              </div>
            </div>
          )}
        </div>

        <ScorePanel
          version={showLive ? null : viewing}
          scoring={scoring}
          scoreFailed={viewing !== null && gen.scoreFailed === viewing.number}
          busy={busy}
          onApply={(instruction) => void refine(instruction)}
          onScoreAgain={() => viewing && void rescore(viewing.number)}
        />
      </div>
    </div>
  );
}
