"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface UiError {
  message: string;
  /** Whether trying again can help. A daily limit cannot be retried away. */
  retryable: boolean;
}

/**
 * An error that says what went wrong and what to do. It always pairs the red
 * with an icon and text, and offers a retry when retrying can help. The
 * visitor's typed input is never cleared by an error.
 */
export function ErrorNotice({
  error,
  onRetry,
}: {
  error: UiError;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-md border border-fault p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex items-start gap-2.5 text-fault">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{error.message}</span>
      </p>
      {error.retryable && onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** A calm, neutral note. Used for the non-coding notice. */
export function CalmNotice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="note"
      className="rounded-md border border-line-strong bg-raised px-4 py-3 text-sm text-muted-foreground"
    >
      {children}
    </p>
  );
}
