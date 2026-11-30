import type { ReactNode } from "react";
import { HelpNav } from "@/components/help/HelpNav";
import { HelpSearch } from "@/components/help/HelpSearch";
import { PageHeader } from "@/components/ui/states";
import { helpSections } from "@/lib/help/content";

/** Help center (v1.1 §7): topics nav, search over every section, and the topic page. */
export default function HelpLayout({ children }: { children: ReactNode }) {
  const sections = helpSections().map((s, id) => ({ id, ...s, text: s.text.slice(0, 1500) }));
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader title="Help" subtitle="How PersonalHub works, written for this version of the app." />
      <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-5 md:px-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <HelpSearch sections={sections} />
          <HelpNav />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
