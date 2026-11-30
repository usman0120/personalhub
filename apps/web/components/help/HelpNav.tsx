"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { HELP_TOPICS } from "@/lib/help/topics";
import { cn, Select } from "@/components/ui/primitives";

/** Topic list (desktop) and a topic picker (mobile). */
export function HelpNav() {
  const path = usePathname();
  const router = useRouter();
  const current = path.split("/")[2] ?? "";
  return (
    <>
      <nav aria-label="Help topics" className="hidden lg:block">
        <ol className="space-y-0.5 text-[13px]">
          {HELP_TOPICS.map((t, i) => (
            <li key={t.slug}>
              <Link
                href={`/help/${t.slug}`}
                aria-current={current === t.slug ? "page" : undefined}
                className={cn("flex min-h-8 items-center gap-2 rounded-md px-2 py-1 hover:bg-accent/60", current === t.slug ? "bg-accent font-medium" : "text-muted-foreground")}
              >
                <span className="w-4 shrink-0 text-right text-[11px] tabular-nums">{i + 1}</span>
                {t.title}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <label className="block lg:hidden">
        <span className="sr-only">Help topic</span>
        <Select value={current} onChange={(e) => router.push(e.target.value ? `/help/${e.target.value}` : "/help")} className="h-10 text-[13px]">
          <option value="">All topics</option>
          {HELP_TOPICS.map((t) => <option key={t.slug} value={t.slug}>{t.title}</option>)}
        </Select>
      </label>
    </>
  );
}
