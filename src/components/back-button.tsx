"use client";

import { ArrowLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/** The forge flow listens for this and, if it can step back, marks the event handled. */
export const GO_BACK_EVENT = "pf-go-back";

/**
 * The back arrow in the header, on every page. On the home page it first asks
 * the forge flow to step back (result, summary, tool, questions, idea). Anywhere
 * else, or when the flow is already at the idea, it goes to the previous page,
 * or home if there is none.
 */
export function BackButton() {
  const pathname = usePathname();
  const router = useRouter();

  const goBack = () => {
    if (pathname === "/") {
      const detail = { handled: false };
      window.dispatchEvent(new CustomEvent(GO_BACK_EVENT, { detail }));
      if (detail.handled) return;
    }
    if (window.history.length > 1) router.back();
    else if (pathname !== "/") router.push("/");
  };

  return (
    <Button type="button" variant="outline" onClick={goBack}>
      <ArrowLeft aria-hidden="true" />
      Back
    </Button>
  );
}
