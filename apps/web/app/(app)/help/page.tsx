import Link from "next/link";
import { HELP_TOPICS } from "@/lib/help/topics";

export const dynamic = "force-static";

export default function HelpIndex() {
  return (
    <div>
      <h2 className="mb-3 text-[15px] font-semibold">Topics</h2>
      <ol className="grid gap-2 sm:grid-cols-2">
        {HELP_TOPICS.map((t, i) => (
          <li key={t.slug}>
            <Link href={`/help/${t.slug}`} className="block h-full rounded-lg border bg-card px-3.5 py-3 hover:bg-accent/40">
              <span className="block text-[13.5px] font-medium"><span className="mr-1.5 text-muted-foreground tabular-nums">{i + 1}.</span>{t.title}</span>
              <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{t.summary}</span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
