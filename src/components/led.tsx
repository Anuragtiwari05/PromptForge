import { cn } from "@/lib/utils";

export type LedState = "idle" | "working" | "done" | "fault";

const STATE_LABEL: Record<LedState, string> = {
  idle: "Idle",
  working: "Working",
  done: "Done",
  fault: "Fault",
};

/**
 * A small status light. The state is always also available as text through
 * the accessible name, so colour is never the only signal.
 */
export function Led({
  state,
  className,
  label,
}: {
  state: LedState;
  className?: string;
  /** Overrides the default accessible name, e.g. "Describe: working". */
  label?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label ?? STATE_LABEL[state]}
      data-state={state}
      className={cn(
        "inline-block size-3 shrink-0 rounded-full border transition-[background-color,border-color,box-shadow] duration-150 ease-mechanical",
        state === "idle" && "border-housing-muted bg-transparent",
        state === "working" &&
          "border-signal bg-signal shadow-[0_0_0_3px_color-mix(in_oklab,var(--signal),transparent_70%)]",
        state === "done" && "border-led-ok bg-led-ok",
        state === "fault" && "border-fault bg-fault",
        className,
      )}
    />
  );
}
