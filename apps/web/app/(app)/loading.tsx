import { ListSkeleton } from "@/components/ui/states";

/** Shown inside the app shell while a not-yet-prefetched page loads, so a switch responds at once. */
export default function Loading() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="h-14 border-b" />
      <ListSkeleton rows={8} />
    </div>
  );
}
