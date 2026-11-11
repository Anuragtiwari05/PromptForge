import Markdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

/**
 * Prompts for Claude are written with XML-style tags such as <persona>. In
 * Markdown a block that starts with a tag counts as raw HTML, and react-markdown
 * drops it. Escaping the opening angle bracket (outside code) keeps the tags
 * and everything inside them on the page as plain text.
 */
export function escapeTags(markdown: string): string {
  let inFence = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line
        .split(/(`[^`]*`)/)
        .map((part) =>
          part.startsWith("`")
            ? part
            : part.replace(/<(?=[/A-Za-z!?])/g, "\\<"),
        )
        .join("");
    })
    .join("\n");
}

/**
 * Renders a prompt as Markdown. Raw HTML is never rendered: tags are escaped
 * to text (so Claude's <persona> tags appear as written), and
 * rehype-sanitize strips anything unsafe from what is left, such as links with
 * a javascript: address.
 */
export function PromptMarkdown({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-4 text-base leading-relaxed">
      <Markdown
        rehypePlugins={[rehypeSanitize]}
        components={{
          h1: (props) => (
            <h2 {...props} className="pt-2 text-xl font-semibold" />
          ),
          h2: (props) => (
            <h3 {...props} className="pt-2 text-lg font-semibold" />
          ),
          h3: (props) => (
            <h4 {...props} className="pt-1 text-base font-semibold" />
          ),
          h4: (props) => <h5 {...props} className="text-base font-semibold" />,
          p: (props) => (
            <p {...props} className="break-words whitespace-pre-wrap" />
          ),
          ul: (props) => (
            <ul {...props} className="flex list-disc flex-col gap-1.5 pl-6" />
          ),
          ol: (props) => (
            <ol
              {...props}
              className="flex list-decimal flex-col gap-1.5 pl-6"
            />
          ),
          a: (props) => (
            <a
              {...props}
              rel="noopener noreferrer nofollow"
              target="_blank"
              className="underline underline-offset-4"
            />
          ),
          code: (props) => (
            <code
              {...props}
              className="rounded-sm bg-raised px-1.5 py-0.5 font-mono text-[0.9em]"
            />
          ),
          pre: (props) => (
            <pre
              {...props}
              className="overflow-x-auto rounded-md border border-line bg-raised p-4 font-mono text-sm"
            />
          ),
          blockquote: (props) => (
            <blockquote
              {...props}
              className="border-l-2 border-line-strong pl-4 text-muted-foreground"
            />
          ),
          hr: () => <hr className="border-line" />,
        }}
      >
        {escapeTags(children)}
      </Markdown>
    </div>
  );
}
