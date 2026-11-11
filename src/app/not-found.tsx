import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Not found · PromptForge",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
        This page doesn&apos;t exist
      </h1>
      <p className="max-w-[44ch] text-muted-foreground">
        The link may have been stopped by whoever shared it, or it may be
        mistyped.
      </p>
      <p>
        <Link href="/" className="underline underline-offset-4">
          Go to PromptForge
        </Link>
      </p>
    </div>
  );
}
