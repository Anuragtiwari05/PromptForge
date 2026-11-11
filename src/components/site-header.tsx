import { HistoryButton } from "@/components/history/history-button";
import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header>
      <div className="mx-auto flex h-16 w-full max-w-[1100px] items-center justify-end gap-2 px-4 sm:px-6">
        <HistoryButton />
        <ThemeToggle />
      </div>
    </header>
  );
}
