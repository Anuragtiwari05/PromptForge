import {
  AUTHOR_GITHUB_URL,
  AUTHOR_LINKEDIN_URL,
  AUTHOR_NAME,
} from "@/config/site";

const linkClass =
  "underline-offset-4 transition-colors duration-150 hover:text-foreground hover:underline";

/** "Built by Xaif", with the author's links once they are filled in (src/config/site.ts). */
export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex w-full max-w-[1100px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
        <p>Built by {AUTHOR_NAME}</p>
        <nav aria-label="Author links" className="flex items-center gap-5">
          {AUTHOR_GITHUB_URL && (
            <a
              href={AUTHOR_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              GitHub
            </a>
          )}
          {AUTHOR_LINKEDIN_URL && (
            <a
              href={AUTHOR_LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={linkClass}
            >
              LinkedIn
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
