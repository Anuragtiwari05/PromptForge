import { ThemeToggle } from "@/components/theme-toggle";

export function SiteHeader() {
  return (
    <header>
      <div className="mx-auto flex h-16 w-full max-w-[1100px] items-center justify-end px-4 sm:px-6">
        <ThemeToggle />
      </div>
    </header>
  );
}
