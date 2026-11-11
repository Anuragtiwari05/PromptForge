import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { CopyPromptButton } from "@/components/share/copy-prompt-button";
import { PromptMarkdown } from "@/components/share/prompt-markdown";
import { SharedPet } from "@/components/share/shared-pet";
import { getSharedPrompt } from "@/lib/share/share";
import { TARGET_INFO } from "@/lib/session/schemas";

// A deleted link must stop working at once, so this page is never cached.
export const dynamic = "force-dynamic";

async function load(slug: string) {
  return getSharedPrompt(await getDb(), slug);
}

export async function generateMetadata({
  params,
}: PageProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const shared = await load(slug);
  if (!shared)
    return { title: "Not found", robots: { index: false, follow: false } };

  const tool = TARGET_INFO[shared.target].name;
  const description =
    `A prompt for ${tool}, built with PromptForge: ${shared.pet.task.goal}`.slice(
      0,
      200,
    );
  return {
    title: `${shared.title} · PromptForge`,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title: shared.title,
      description,
      type: "article",
      siteName: "PromptForge",
    },
  };
}

export default async function SharedPromptPage({
  params,
}: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const shared = await load(slug);
  if (!shared) notFound();

  const tool = TARGET_INFO[shared.target].name;

  return (
    <article className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <p className="w-fit rounded-full border border-line-strong px-3.5 py-1 text-sm">
          Prompt for {tool}
        </p>
        <h1 className="max-w-[28ch] text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
          {shared.title}
        </h1>
      </header>

      <SharedPet pet={shared.pet} />

      <section aria-label="Prompt" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">The prompt</h2>
          <CopyPromptButton text={shared.content} />
        </div>
        <div className="rounded-md border border-line bg-surface p-4 sm:p-6">
          <PromptMarkdown>{shared.content}</PromptMarkdown>
        </div>
      </section>

      <p className="text-sm text-muted-foreground">
        <Link
          href="/"
          className="underline underline-offset-4 hover:text-foreground"
        >
          Made with PromptForge
        </Link>
      </p>
    </article>
  );
}
