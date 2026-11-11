import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex h-16 w-full max-w-[1100px] items-center justify-between px-4 sm:px-6">
        <span className="font-plate text-xl">PromptForge</span>
        <ThemeToggle />
      </div>
    </header>
  );
}
