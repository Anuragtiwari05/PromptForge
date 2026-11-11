"use client";

import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { createSpring, PRESS } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * An option chip. It is a real radio button or checkbox underneath, so
 * keyboard use (Tab, Space, arrow keys) and screen readers work for free. It
 * presses down like a physical key, and a multi-choice chip shows a check mark
 * when it is on.
 */
export function Chip({
  type,
  name,
  label,
  checked,
  onChange,
  lang,
  disabled,
}: {
  type: "radio" | "checkbox";
  name: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** BCP-47 code of the label's language, so the right glyphs are chosen. */
  lang?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const reduced = useReducedMotion() ?? false;

  return (
    <motion.label
      htmlFor={id}
      whileTap={disabled || reduced ? undefined : PRESS.chip}
      transition={createSpring(reduced, "snappy")}
      className={cn(
        "relative inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-sm select-none",
        "transition-[background-color,border-color,color] duration-150 ease-out-expo",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink",
        checked
          ? "border-ink bg-ink text-background"
          : "border-line-strong bg-transparent text-foreground hover:border-ink",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      <input
        id={id}
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
      {type === "checkbox" && checked && (
        <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
      )}
      <span lang={lang}>{label}</span>
    </motion.label>
  );
}
