"use client";

import type { ComponentType } from "react";

import Link from "next/link";
import { cn } from "@/components/ui/primitives";
import type { SettingsSection } from "./sections";
import { SETTINGS_HELP } from "@/lib/help/topics";
import { PageHeader } from "@/components/ui/states";
import { AreasSection, GeneralSection, TagsSection } from "@/components/settings/basic";
import { RulesSection } from "@/components/settings/rules";
import { AiSection } from "@/components/settings/ai";
import { SecuritySection } from "@/components/settings/security";
import { NotificationsSection } from "@/components/settings/notifications";
import { CaptureSection, DataSection, StorageSection } from "@/components/settings/system";

const SECTIONS: Record<SettingsSection, { label: string; C: ComponentType }> = {
  general: { label: "General", C: GeneralSection },
  areas: { label: "Areas", C: AreasSection },
  tags: { label: "Tags", C: TagsSection },
  rules: { label: "Rules", C: RulesSection },
  ai: { label: "AI", C: AiSection },
  capture: { label: "Capture", C: CaptureSection },
  storage: { label: "Storage", C: StorageSection },
  notifications: { label: "Notifications", C: NotificationsSection },
  security: { label: "Security", C: SecuritySection },
  data: { label: "Data", C: DataSection },
};

export function SettingsView({ section: key }: { section: SettingsSection }) {
  const { C } = SECTIONS[key];
  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        title="Settings"
        subtitle="Preferences, AI, capture, storage, security and your data."
        actions={<Link href={`/help/${SETTINGS_HELP[key] ?? "getting-started"}`} className="text-[12.5px] text-muted-foreground underline underline-offset-2 hover:text-foreground">Learn more about {SECTIONS[key].label}</Link>}
      />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav className="scrollbar-thin flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2 md:w-48 md:flex-col md:border-r md:border-b-0 md:px-2 md:py-3" aria-label="Settings sections">
          {Object.entries(SECTIONS).map(([k, v]) => (
            <Link key={k} href={`/settings/${k}`} aria-current={k === key ? "page" : undefined} className={cn("shrink-0 rounded-md px-2.5 py-1.5 text-[13px]", k === key ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>
              {v.label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 flex-1 px-4 py-5 md:px-8 md:py-6">
          <div className="max-w-2xl">
            <C />
          </div>
        </div>
      </div>
    </div>
  );
}
