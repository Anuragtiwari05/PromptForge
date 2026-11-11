import { Led, type LedState } from "@/components/led";
import { cn } from "@/lib/utils";

export const STEPS = [
  { id: "describe", label: "Describe" },
  { id: "clarify", label: "Clarify" },
  { id: "prompt", label: "Prompt" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];

/**
 * The three-step rail: Describe, Clarify, Prompt. It sits on a machine-green
 * track. The current step shows a yellow light, finished steps a green one.
 */
export function StepRail({ current }: { current: StepId }) {
  const currentIndex = STEPS.findIndex((step) => step.id === current);

  return (
    <nav aria-label="Progress">
      <ol className="flex items-center rounded-sm bg-housing px-3 py-3 text-housing-ink sm:px-4">
        {STEPS.map((step, index) => {
          const state: LedState =
            index < currentIndex
              ? "done"
              : index === currentIndex
                ? "working"
                : "idle";
          const isCurrent = index === currentIndex;

          return (
            <li
              key={step.id}
              aria-current={isCurrent ? "step" : undefined}
              // Connectors stretch to fill the track and shrink on small screens.
              className={cn(
                "flex items-center",
                index > 0 && "min-w-0 flex-1 sm:flex-none",
              )}
            >
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "mx-2 h-0.5 min-w-2 flex-1 rounded-full sm:mx-4 sm:w-16 sm:flex-none",
                    index <= currentIndex ? "bg-led-ok" : "bg-housing-muted/40",
                  )}
                />
              )}
              <span className="flex shrink-0 items-center gap-2">
                <Led
                  state={state}
                  label={`Step ${index + 1} of ${STEPS.length}, ${
                    state === "done"
                      ? "done"
                      : state === "working"
                        ? "current"
                        : "not started"
                  }`}
                />
                <span
                  className={cn(
                    "text-sm",
                    isCurrent
                      ? "font-semibold text-housing-ink"
                      : "text-housing-muted",
                  )}
                >
                  {step.label}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
