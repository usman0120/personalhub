import Link from "next/link";

export const metadata = { title: "Offline · PersonalHub" };

/**
 * Served by the service worker when a page that isn't cached is opened without a connection
 * (v1.1.1). The main screens are precached, so they work offline and sync when you're back.
 */
export default function OfflinePage() {
  const links = [
    { href: "/", label: "Home" },
    { href: "/inbox", label: "Inbox" },
    { href: "/library", label: "Library" },
    { href: "/tasks", label: "Tasks" },
    { href: "/projects", label: "Projects" },
  ];
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-lg font-semibold">You&apos;re offline</h1>
      <p className="text-[13.5px] text-muted-foreground">
        This page needs a connection. Your main screens work offline: anything you capture or change is
        saved on this device and syncs when you&apos;re back online.
      </p>
      <nav aria-label="Available offline" className="flex flex-wrap justify-center gap-2">
        {links.map((l) => (
          // Plain <a>: a full navigation lets the service worker serve the cached page.
          <a key={l.href} href={l.href} className="inline-flex min-h-11 items-center rounded-md border px-4 text-[13.5px] hover:bg-accent">
            {l.label}
          </a>
        ))}
      </nav>
      <p className="text-[12px] text-muted-foreground">
        <Link href="/help/mobile" className="underline underline-offset-2">How offline works</Link>
      </p>
    </main>
  );
}
