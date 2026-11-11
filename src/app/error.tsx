"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Something went wrong while drawing a page. Offers a retry and a way home. */
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
        Something went wrong
      </h1>
      <p className="max-w-[44ch] text-muted-foreground">
        That page could not be shown. Nothing you typed was lost on the server.
        Try again, and if it keeps happening, come back in a few minutes.
      </p>
      <div className="flex items-center gap-3">
        <Button type="button" onClick={reset}>
          Try again
        </Button>
        <Button asChild variant="ghost">
          <Link href="/">Go to PromptForge</Link>
        </Button>
      </div>
    </div>
  );
}
