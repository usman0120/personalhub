import { captureOrQueue, flashBadge, flushQueue, getSettings, HUB_ORIGIN, isRestricted, readPage, saveSettings, suggest } from "./lib/api";

const MENUS = [
  { id: "save-page", title: "Save page to PersonalHub", contexts: ["page"] },
  { id: "save-link", title: "Save link", contexts: ["link"] },
  { id: "save-selection", title: "Save selection as note", contexts: ["selection"] },
  { id: "save-image", title: "Save image link", contexts: ["image"] },
  { id: "save-with-note", title: "Save with note…", contexts: ["page", "link"] },
] as const;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const m of MENUS) chrome.contextMenus.create({ id: m.id, title: m.title, contexts: [...m.contexts] as [chrome.contextMenus.ContextType, ...chrome.contextMenus.ContextType[]] });
  });
  void flushQueue();
});
chrome.runtime.onStartup.addListener(() => void flushQueue());

async function save(input: Parameters<typeof captureOrQueue>[0]) {
  try {
    const { defaultAreaId, autoAi } = await getSettings();
    const r = await captureOrQueue({ areaId: defaultAreaId ?? undefined, runAi: autoAi, ...input });
    await flashBadge(r.queued ? "!" : "✓");
    if (r.result && autoAi && !r.result.duplicateOf) void suggest(r.result.itemId).catch(() => {});
  } catch {
    await flashBadge("!");
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const pageUrl = info.pageUrl ?? tab?.url;
  switch (info.menuItemId) {
    case "save-page":
      if (!isRestricted(pageUrl) || pageUrl?.startsWith("http")) void save({ source: "extension", url: pageUrl, title: tab?.title, faviconUrl: tab?.favIconUrl });
      break;
    case "save-link":
      void save({ source: "extension", url: info.linkUrl, title: info.selectionText || undefined });
      break;
    case "save-selection":
      void save({ source: "extension", kind: "note", text: info.selectionText ?? "", note: pageUrl ? `Source: ${tab?.title ?? ""} ${pageUrl}`.trim() : undefined, title: (info.selectionText ?? "").slice(0, 80) });
      break;
    case "save-with-note":
      // Prefill the popup and open it (a context-menu click counts as the user gesture).
      void chrome.storage.session
        .set({ pending: { url: info.linkUrl ?? pageUrl, title: info.linkUrl ? info.selectionText ?? "" : tab?.title ?? "" } })
        .then(() => chrome.action.openPopup())
        .catch(() => flashBadge("!"));
      break;
    case "save-image":
      void save({ source: "extension", url: info.srcUrl, title: `Image from ${tab?.title ?? "page"}`, note: pageUrl ? `Found on ${pageUrl}` : undefined });
      break;
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "quick-save") return;
  const active = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (!active?.url || !/^https?:/.test(active.url)) return void flashBadge("!");
  const page = active.id ? await readPage(active.id, active.url) : { selection: "", description: "" };
  await save({ source: "extension", url: active.url, title: active.title, faviconUrl: active.favIconUrl, selection: page.selection || undefined, description: page.description || undefined });
});

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === "flush") void flushQueue().then(reply);
  return true;
});

/**
 * One-click connect (§5.2): only the hub origin may message us (externally_connectable + check).
 * `connect` stores the token the hub just created for this browser and closes the connect tab.
 */
chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : "");
  if (origin !== HUB_ORIGIN) return void reply({ ok: false, error: "origin not allowed" });
  if (msg?.type === "ping") {
    void getSettings().then((s) => reply({ ok: true, version: chrome.runtime.getManifest().version, connected: Boolean(s.token) }));
    return true;
  }
  if (msg?.type === "connect" && typeof msg.token === "string" && /^ph_[A-Za-z0-9_-]{20,}$/.test(msg.token)) {
    void saveSettings({ token: msg.token, hubUrl: origin, tokenName: String(msg.name ?? "").slice(0, 60) })
      .then(() => chrome.storage.local.remove("taxonomy"))
      .then(() => {
        reply({ ok: true });
        void flashBadge("✓");
        if (sender.tab?.id) setTimeout(() => void chrome.tabs.remove(sender.tab!.id!).catch(() => {}), 1500);
      });
    return true;
  }
  reply({ ok: false, error: "unknown message" });
});
