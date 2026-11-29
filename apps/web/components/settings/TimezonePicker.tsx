"use client";

import { useMemo, useState } from "react";
import { Command } from "cmdk";
import { Check, ChevronsUpDown } from "lucide-react";
import { Popover } from "@/components/ui/overlay";
import { Button, cn } from "@/components/ui/primitives";

export const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** Searchable timezone combobox (cmdk) — replaces a 400-option select. */
export function TimezonePicker({ value, onChange }: { value?: string; onChange: (tz: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = value || browserZone();
  const zones = useMemo(() => (typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : ["Asia/Karachi", "UTC"]), []);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      className="w-64 p-0"
      trigger={
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label="Timezone" className="w-56 justify-between font-normal">
          <span className="truncate">{current.replace(/_/g, " ")}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      }
    >
      <Command className="text-[13px]">
        <Command.Input autoFocus placeholder="Search city or region…" className="h-9 w-full border-b bg-transparent px-3 outline-none placeholder:text-muted-foreground" />
        <Command.List className="scrollbar-thin max-h-64 overflow-y-auto p-1">
          <Command.Empty className="px-2 py-3 text-muted-foreground">No timezone found.</Command.Empty>
          {zones.map((z) => (
            <Command.Item
              key={z}
              value={z.replace(/_/g, " ")}
              onSelect={() => {
                onChange(z);
                setOpen(false);
              }}
              className="flex cursor-default items-center gap-2 rounded px-2 py-1.5 data-[selected=true]:bg-accent"
            >
              <Check className={cn("size-3.5", z === current ? "opacity-100" : "opacity-0")} />
              {z.replace(/_/g, " ")}
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </Popover>
  );
}
