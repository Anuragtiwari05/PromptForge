"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Copies the raw prompt text and says so for two seconds. */
export function CopyPromptButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => void copy()}
      >
        {state === "done" ? (
          <Check aria-hidden="true" className="size-4" strokeWidth={3} />
        ) : (
          <Copy aria-hidden="true" className="size-4" />
        )}
        {state === "done"
          ? "Copied"
          : state === "failed"
            ? "Couldn't copy"
            : "Copy"}
      </Button>
      <span role="status" className="sr-only">
        {state === "done" ? "Copied to clipboard" : ""}
      </span>
    </>
  );
}
