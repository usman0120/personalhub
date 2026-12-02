import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { HelpArticle } from "@/components/help/HelpArticle";
import { ShortcutList } from "@/components/shell/Shortcuts";
import { helpBody, helpHeadings } from "@/lib/help/content";
import { HELP_ALIASES, HELP_TOPICS } from "@/lib/help/topics";

// Rendered per request (not static): the CSP nonce is per request, and static HTML carries none, so
// its scripts would be blocked. Content files are bundled via outputFileTracingIncludes (next.config).
export const dynamicParams = false;

export function generateStaticParams() {
  return [...HELP_TOPICS.map((t) => ({ slug: t.slug })), ...Object.keys(HELP_ALIASES).map((slug) => ({ slug }))];
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = HELP_TOPICS.find((x) => x.slug === slug);
  return { title: t ? `${t.title} · Help · PersonalHub` : "Help · PersonalHub" };
}

export default async function HelpTopicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (HELP_ALIASES[slug]) permanentRedirect(`/help/${HELP_ALIASES[slug]}`);
  const index = HELP_TOPICS.findIndex((t) => t.slug === slug);
  const topic = HELP_TOPICS[index];
  if (!topic) notFound();
  const body = helpBody(slug);
  const headings = helpHeadings(body);
  const prev = HELP_TOPICS[index - 1];
  const next = HELP_TOPICS[index + 1];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_200px]">
      <article aria-labelledby="help-title" className="min-w-0 max-w-3xl">
        <h2 id="help-title" className="text-xl font-semibold tracking-tight">{topic.title}</h2>
        <p className="mt-1 text-[13.5px] text-muted-foreground">{topic.summary}</p>
        <HelpArticle body={body} />
        {slug === "shortcuts" ? <div className="mt-6"><ShortcutList /></div> : null}
        <nav aria-label="More topics" className="mt-10 flex flex-wrap justify-between gap-3 border-t pt-4 text-[13px]">
          {prev ? <Link href={`/help/${prev.slug}`} className="hover:underline">← {prev.title}</Link> : <span />}
          {next ? <Link href={`/help/${next.slug}`} className="hover:underline">{next.title} →</Link> : null}
        </nav>
      </article>
      {headings.length > 1 ? (
        <nav aria-label="On this page" className="hidden xl:sticky xl:top-4 xl:block xl:self-start">
          <p className="mb-1.5 text-xs font-medium text-muted-foreground uppercase">On this page</p>
          <ul className="space-y-1 text-[12.5px]">
            {headings.map((h) => <li key={h.anchor}><a href={`#${h.anchor}`} className="text-muted-foreground hover:text-foreground">{h.heading}</a></li>)}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
