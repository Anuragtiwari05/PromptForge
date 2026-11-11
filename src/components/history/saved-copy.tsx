"use client";

import { Check, Copy, Download } from "lucide-react";
import { useState } from "react";
import { StepHeading } from "@/components/flow/step-heading";
import { OutputConsole } from "@/components/output-console";
import { SharedPet } from "@/components/share/shared-pet";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/history/format";
import type { HistoryEntry } from "@/lib/history/store";
import { TARGET_INFO } from "@/lib/session/schemas";

/**
 * A prompt from History whose session is no longer on the server. It is shown
 * read-only from the copy saved in this browser. Copy and Download still work.
 */
export function SavedCopy({
  entry,
  headingRef,
}: {
  entry: HistoryEntry;
  headingRef: React.Ref<HTMLHeadingElement>;
}) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(entry.content);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2000);
  };

  const download = () => {
    const blob = new Blob([entry.content], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `promptforge-${entry.target}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      <StepHeading ref={headingRef} eyebrow="Saved copy">
        {entry.title}
      </StepHeading>

      <p className="text-muted-foreground">
        This session is no longer on the server, so this is the copy saved in
        this browser on {timeAgo(entry.updatedAt)}. You can read, copy and
        download it.
      </p>

      <SharedPet pet={entry.pet} />

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            For {TARGET_INFO[entry.target].name}
            {entry.score !== null && ` · Score ${entry.score}`}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void copy()}
            >
              {copied === "done" ? (
                <Check aria-hidden="true" className="size-4" strokeWidth={3} />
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
              onClick={download}
            >
              <Download aria-hidden="true" className="size-4" />
              Download .md
            </Button>
          </div>
        </div>
        <OutputConsole text={entry.content} forging={false} />
      </div>
    </div>
  );
}
