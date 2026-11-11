import { BackButton, RestartButton } from "@/components/back-button";
import { HistoryButton } from "@/components/history/history-button";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header>
      <div className="mx-auto flex h-16 w-full max-w-[1100px] items-center justify-between gap-2 px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <BackButton />
          <RestartButton />
        </div>
        <div className="flex items-center gap-2">
          <HistoryButton />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
