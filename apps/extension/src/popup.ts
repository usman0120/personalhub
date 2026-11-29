import { cleanTags, type CaptureInput } from "@personalhub/shared";
import { prepareFile } from "@personalhub/shared/files";
import {
  ApiError, captureOrQueue, connectUrl, flushQueue, getSettings, isRestricted, queueSize, readPage, recentSaves, suggest, taxonomy, undoCapture,
  uploadFile,
} from "./lib/api";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const els = {
  title: $<HTMLInputElement>("title"), url: $("url"), favicon: $<HTMLImageElement>("favicon"), selection: $("selection"),
  areas: $("areas"), tags: $<HTMLInputElement>("tags"), tagList: $("tagList"), note: $<HTMLTextAreaElement>("note"),
  ai: $<HTMLInputElement>("ai"), msg: $("msg"), save: $<HTMLButtonElement>("save"), form: $("form"), done: $("done"),
  doneTitle: $("doneTitle"), doneSub: $("doneSub"), openItem: $<HTMLAnchorElement>("openItem"), undo: $<HTMLAnchorElement>("undo"),
  footer: $("footer"), queue: $("queue"), more: $("more"), menu: $("menu"),
};

let tab: chrome.tabs.Tab | undefined;
let kind: "link" | "idea" | "note" = "link";
let areaId: string | null = null;
let page = { selection: "", description: "" };
let hubUrl = "";

const say = (text: string, tone: "ok" | "err" | "warn" | "" = "") => {
  els.msg.textContent = text;
  els.msg.className = `msg ${tone}`;
};

function renderAreas(areas: Array<{ id: string; name: string; color: string }>) {
  els.areas.replaceChildren(
    ...areas.map((a) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(a.id === areaId));
      const dot = document.createElement("i");
      dot.style.background = a.color;
      b.append(dot, document.createTextNode(a.name));
      b.onclick = () => {
        areaId = areaId === a.id ? null : a.id;
        for (const c of els.areas.children) c.setAttribute("aria-checked", "false");
        b.setAttribute("aria-checked", String(areaId === a.id));
      };
      return b;
    }),
  );
}

async function updateQueue() {
  const n = await queueSize();
  els.queue.textContent = n ? `${n} queued` : "";
}

async function init() {
  const settings = await getSettings();
  hubUrl = settings.hubUrl.replace(/\/$/, "");
  areaId = settings.defaultAreaId;
  els.ai.checked = settings.autoAi;
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  els.title.value = tab?.title ?? "";
  els.url.textContent = tab?.url ?? "";
  if (tab?.favIconUrl && /^https?:/.test(tab.favIconUrl)) {
    els.favicon.src = tab.favIconUrl;
    els.favicon.hidden = false;
  }
  if (!settings.token) {
    say("Connect this browser to your hub (one click, no copy-paste).", "warn");
    els.save.textContent = "Connect";
    els.save.onclick = () => void chrome.tabs.create({ url: connectUrl(hubUrl) }).then(() => window.close());
    return;
  }
  // "Save with note…" from the context menu prefills the form.
  const { pending } = (await chrome.storage.session.get("pending")) as { pending?: { url?: string; title?: string } };
  if (pending) {
    await chrome.storage.session.remove("pending");
    if (pending.url) {
      tab = { ...(tab ?? ({} as chrome.tabs.Tab)), url: pending.url, title: pending.title || pending.url };
      els.title.value = pending.title || pending.url;
      els.url.textContent = pending.url;
    }
    setTimeout(() => els.note.focus(), 50);
  }
  void renderRecent();
  if (tab?.id) page = await readPage(tab.id, tab.url);
  if (page.selection) {
    els.selection.textContent = page.selection;
    els.selection.hidden = false;
  }
  if (isRestricted(tab?.url)) say("This page can't be read; only its URL will be saved.", "warn");
  void flushQueue().then(updateQueue);
  try {
    const t = await taxonomy();
    areaId ??= t.defaultAreaId;
    renderAreas(t.areas);
    els.tagList.replaceChildren(...t.tags.slice(0, 100).map((x) => Object.assign(document.createElement("option"), { value: x.slug })));
  } catch (e) {
    say(e instanceof ApiError && e.offline ? "Offline — saves will be queued." : (e as Error).message, "warn");
  }
  if (!pending) {
    els.title.focus();
    els.title.select();
  }
}

async function renderRecent() {
  const list = await recentSaves();
  $("recent").hidden = !list.length;
  $("recentList").replaceChildren(
    ...list.map((r) => {
      const li = document.createElement("li");
      const a = Object.assign(document.createElement("a"), { href: "#", textContent: r.title, title: r.url ?? r.title });
      a.onclick = (e) => {
        e.preventDefault();
        void chrome.tabs.create({ url: `${hubUrl}/item/${r.itemId}` });
      };
      li.append(a);
      return li;
    }),
  );
}

// ---------- screenshot (visible tab or a region) → compressed → R2 (§5.3) ----------
let shot: { dataUrl: string; rect: { x: number; y: number; w: number; h: number } | null } | null = null;

async function startScreenshot() {
  els.menu.hidden = true;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT, { format: "png" });
    shot = { dataUrl, rect: null };
    ($("shotImg") as HTMLImageElement).src = dataUrl;
    els.form.hidden = true;
    els.footer.hidden = true;
    $("recent").hidden = true;
    $("shotView").hidden = false;
  } catch (e) {
    say(`Can't capture this tab: ${(e as Error).message}`, "err");
  }
}

function wireCrop() {
  const stage = $("stage");
  const sel = $("sel");
  let origin: { x: number; y: number } | null = null;
  const pos = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    return { x: Math.max(0, Math.min(e.clientX - r.left, r.width)), y: Math.max(0, Math.min(e.clientY - r.top, r.height)) };
  };
  stage.onpointerdown = (e) => {
    origin = pos(e);
    stage.setPointerCapture(e.pointerId);
  };
  stage.onpointermove = (e) => {
    if (!origin || !shot) return;
    const p = pos(e);
    const rect = { x: Math.min(origin.x, p.x), y: Math.min(origin.y, p.y), w: Math.abs(p.x - origin.x), h: Math.abs(p.y - origin.y) };
    shot.rect = rect;
    Object.assign(sel.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    sel.hidden = false;
    ($("shotArea") as HTMLButtonElement).disabled = rect.w < 8 || rect.h < 8;
  };
  stage.onpointerup = () => (origin = null);
}

async function shotBlob(region: boolean): Promise<Blob> {
  const img = $("shotImg") as HTMLImageElement;
  const full = await (await fetch(shot!.dataUrl)).blob();
  if (!region || !shot?.rect) return full;
  const scale = img.naturalWidth / img.clientWidth;
  const r = shot.rect;
  const bmp = await createImageBitmap(full, Math.round(r.x * scale), Math.round(r.y * scale), Math.round(r.w * scale), Math.round(r.h * scale));
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  return c.convertToBlob({ type: "image/png" });
}

async function saveScreenshot(region: boolean) {
  if (!shot) return;
  for (const id of ["shotFull", "shotArea", "shotCancel"]) ($(id) as HTMLButtonElement).disabled = true;
  const status = $("shotView").querySelector(".hint")!;
  try {
    status.textContent = "Compressing…";
    const blob = await shotBlob(region);
    const prepared = await prepareFile(new File([blob], `screenshot-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`, { type: "image/png" }));
    status.textContent = "Saving…";
    const pageUrl = tab?.url && /^https?:/.test(tab.url) ? tab.url : undefined;
    const r = await captureOrQueue({
      source: "extension", kind: "note", title: `Screenshot · ${tab?.title ?? "page"}`.slice(0, 300),
      ...(pageUrl ? { text: `Screenshot of ${pageUrl}` } : { text: "Screenshot" }), note: els.note.value.trim() || undefined,
    });
    if (!r.result) throw new Error("You're offline; screenshots aren't queued.");
    const up = await uploadFile(r.result.itemId, prepared);
    const saved = up.originalBytes - up.bytes;
    status.textContent = `Saved ✓${saved > 0 ? ` · ${Math.round((saved / up.originalBytes) * 100)}% smaller` : ""}`;
    setTimeout(() => window.close(), 1800);
  } catch (e) {
    const scope = e instanceof ApiError && e.code === "FORBIDDEN" ? " Reconnect the extension to allow file uploads." : "";
    status.textContent = `${(e as Error).message}${scope}`;
    for (const id of ["shotFull", "shotCancel"]) ($(id) as HTMLButtonElement).disabled = false;
  }
}

async function save() {
  if (!tab?.url) return;
  els.save.disabled = true;
  say("Saving…");
  const input: CaptureInput = {
    source: "extension",
    kind,
    title: els.title.value.trim() || undefined,
    ...(kind === "link" || /^https?:/.test(tab.url) ? { url: /^https?:/.test(tab.url) ? tab.url : undefined } : {}),
    ...(!/^https?:/.test(tab.url) ? { text: `${els.title.value} ${tab.url}` } : {}),
    selection: page.selection || undefined,
    description: page.description || undefined,
    note: els.note.value.trim() || undefined,
    areaId: areaId ?? undefined,
    tags: cleanTags(els.tags.value.split(/[,\s]+/)),
    faviconUrl: tab.favIconUrl && /^https?:/.test(tab.favIconUrl) ? tab.favIconUrl : undefined,
    runAi: els.ai.checked,
  };
  try {
    const r = await captureOrQueue(input);
    els.form.hidden = true;
    els.footer.hidden = true;
    els.done.hidden = false;
    if (r.queued) {
      els.doneTitle.textContent = "Queued";
      els.doneSub.textContent = "You're offline. It will be sent automatically.";
      els.openItem.hidden = els.undo.hidden = $("undoSep").hidden = true;
    } else if (r.result) {
      const { itemId, duplicateOf } = r.result;
      els.doneTitle.textContent = duplicateOf ? "Already saved" : "Saved ✓";
      els.doneSub.textContent = duplicateOf ? "Your note was added to the existing item." : "It's in your Inbox.";
      els.openItem.onclick = (e) => {
        e.preventDefault();
        void chrome.tabs.create({ url: `${hubUrl}/item/${itemId}` });
      };
      if (duplicateOf) els.undo.hidden = $("undoSep").hidden = true;
      els.undo.onclick = async (e) => {
        e.preventDefault();
        try {
          await undoCapture(itemId);
          els.doneTitle.textContent = "Removed";
          els.doneSub.textContent = "";
          els.undo.hidden = $("undoSep").hidden = els.openItem.hidden = true;
        } catch (err) {
          els.doneSub.textContent = (err as Error).message;
        }
      };
      if (els.ai.checked && !duplicateOf) {
        // §5.3: show what Smart capture did; the item itself offers Undo.
        els.doneSub.textContent = "It's in your Inbox. Organising with AI…";
        void suggest(itemId)
          .then((r) => {
            const res = r as { appliedFields?: string[]; suggestion?: { tags?: string[] } };
            const tags = res.suggestion?.tags?.slice(0, 3).join(", ");
            els.doneSub.textContent = res.appliedFields?.length
              ? `AI added: ${res.appliedFields.join(", ")}${tags ? ` · ${tags}` : ""}. Undo from the item.`
              : `AI suggestions are waiting in your Inbox${tags ? ` · ${tags}` : ""}.`;
          })
          .catch(() => (els.doneSub.textContent = "It's in your Inbox. AI will organise it shortly."));
        setTimeout(() => window.close(), 7000);
      } else setTimeout(() => window.close(), 4000);
    }
  } catch (e) {
    say((e as Error).message, "err");
    els.save.disabled = false;
  }
}

async function saveAllTabs() {
  els.menu.hidden = true;
  const granted = await chrome.permissions.request({ permissions: ["tabs"] });
  if (!granted) return say("Permission needed to read all tabs.", "warn");
  const tabs = (await chrome.tabs.query({ currentWindow: true })).filter((t) => !t.pinned && t.url && /^https?:/.test(t.url)).slice(0, 50);
  if (!tabs.length) return say("No tabs to save.", "warn");
  if (!confirm(`Save ${tabs.length} tabs to your Inbox?`)) return;
  const tag = `session-${new Date().toISOString().slice(0, 10)}`;
  let ok = 0;
  let queued = 0;
  for (const [i, t] of tabs.entries()) {
    say(`Saving ${i + 1}/${tabs.length}…`);
    try {
      const r = await captureOrQueue({ source: "extension", url: t.url, title: t.title, tags: [tag], faviconUrl: t.favIconUrl });
      if (r.queued) queued++;
      else ok++;
    } catch {
      /* skip */
    }
  }
  say(`Saved ${ok} tabs${queued ? `, ${queued} queued` : ""} · #${tag}`, "ok");
  void updateQueue();
}

document.querySelectorAll<HTMLButtonElement>(".seg button").forEach((b) => {
  b.onclick = () => {
    kind = b.dataset.kind as typeof kind;
    document.querySelectorAll(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  };
});
els.save.onclick = () => void save();
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !(e.target instanceof HTMLTextAreaElement) && !els.save.disabled && !els.form.hidden) {
    e.preventDefault();
    void save();
  }
  if (e.key === "Escape") els.menu.hidden = true;
});
els.more.onclick = () => (els.menu.hidden = !els.menu.hidden);
$("saveAll").onclick = () => void saveAllTabs();
$("shot").onclick = () => void startScreenshot();
$("shotFull").onclick = () => void saveScreenshot(false);
$("shotArea").onclick = () => void saveScreenshot(true);
$("shotCancel").onclick = () => {
  shot = null;
  $("shotView").hidden = true;
  els.form.hidden = false;
  els.footer.hidden = false;
  void renderRecent();
};
wireCrop();
$("openHub").onclick = () => void chrome.tabs.create({ url: hubUrl });
$("openOptions").onclick = () => chrome.runtime.openOptionsPage();

void init().then(updateQueue);
