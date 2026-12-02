type ChronoEn = typeof import("chrono-node/en");

/**
 * The date parser is loaded on demand: chrono-node builds large regexes when its module loads (about
 * 0.4 s of script on a mid-range phone), and only English is used (the default entry bundles every
 * locale). Anything that saves parsed dates must `await loadDateParser()` first; until then
 * `parseTask` still reads `!1`, `#project` and `@area` but leaves dates empty (enough for the live
 * type hint while typing).
 */
let chrono: ChronoEn | null = null;
let chronoLoading: Promise<void> | null = null;
export function loadDateParser(): Promise<void> {
  chronoLoading ??= import("chrono-node/en").then((m) => {
    chrono = m;
  });
  return chronoLoading;
}
export const dateParserLoaded = () => chrono !== null;
const parseDates = (text: string, now: Date) => (chrono ? chrono.parse(text, now, { forwardDate: true }) : []);
import { extractFirstUrl, isHttpUrl } from "./url";
import { slugify } from "./text";

export type QuickAddType = "link" | "task" | "idea" | "note";

export interface ParsedTask {
  title: string;
  due: number | null;
  dueHasTime: boolean;
  priority: 1 | 2 | 3;
  projectToken: string | null;
  tags: string[];
  areaToken: string | null;
  /** v1.1 §4: `!remind 9am` (or a timed due date) sets an exact reminder. */
  remindAt: number | null;
}

export interface QuickAddResult {
  type: QuickAddType;
  /** Text with prefixes and tokens removed. */
  title: string;
  text: string;
  url: string | null;
  tags: string[];
  areaToken: string | null;
  task: ParsedTask | null;
}

const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]{1,40})/gu;
const AREA_RE = /(^|\s)@([\p{L}\p{N}_-]{1,40})/gu;
const PRIORITY_RE = /(^|\s)!([123])(?=\s|$)/;
const REMIND_RE = /(^|\s)!remind\b/i;

function collect(re: RegExp, text: string): { tokens: string[]; rest: string } {
  const tokens: string[] = [];
  const rest = text.replace(re, (_m, lead: string, tok: string) => {
    tokens.push(tok);
    return lead;
  });
  return { tokens, rest };
}

const squash = (s: string) => s.replace(/\s{2,}/g, " ").trim();

/**
 * Parses natural-language task text: "submit proposal fri 5pm !1 #PersonalHub @study".
 * `#token` is the project (first one), `@token` the area, `!1..3` the priority (1 = high).
 */
export function parseTask(input: string, now: Date = new Date()): ParsedTask {
  let text = input.trim();
  let priority: 1 | 2 | 3 = 2;
  // `!remind <when>`: the time expression right after the token (chrono), else "at the due time".
  let remind: { at: number | null } | null = null;
  const rm = REMIND_RE.exec(text);
  if (rm) {
    const after = text.slice(rm.index + rm[0].length);
    const hit = parseDates(after, now)[0];
    const leading = hit && after.slice(0, hit.index).trim() === "";
    remind = { at: leading ? hit!.start.date().getTime() : null };
    const cut = leading ? hit!.index + hit!.text.length : 0;
    text = text.slice(0, rm.index) + rm[1] + after.slice(cut);
  }
  const pm = PRIORITY_RE.exec(text);
  if (pm) {
    priority = Number(pm[2]) as 1 | 2 | 3;
    text = text.replace(PRIORITY_RE, "$1");
  }
  const tagRes = collect(TAG_RE, text);
  const areaRes = collect(AREA_RE, tagRes.rest);
  text = areaRes.rest;

  let due: number | null = null;
  let dueHasTime = false;
  const results = parseDates(text, now);
  const r = results[0];
  if (r) {
    const date = r.start.date();
    dueHasTime = r.start.isCertain("hour");
    if (!dueHasTime) date.setHours(23, 59, 0, 0);
    due = date.getTime();
    text = text.slice(0, r.index) + text.slice(r.index + r.text.length);
  }
  const title = squash(text) || squash(input);
  let remindAt: number | null = null;
  if (remind?.at) remindAt = remind.at;
  else if (remind && due) remindAt = dueHasTime ? due : new Date(new Date(due).setHours(9, 0, 0, 0)).getTime();
  else if (dueHasTime && due) remindAt = due;
  return {
    title,
    due,
    dueHasTime,
    priority,
    projectToken: tagRes.tokens[0] ?? null,
    tags: [],
    areaToken: areaRes.tokens[0] ?? null,
    remindAt,
  };
}

/** Quick capture parser: URL → link; `[]`/`todo:` → task; `idea:` → idea; `note:` or anything else → note. */
export function parseQuickAdd(input: string, now: Date = new Date()): QuickAddResult {
  const raw = input.trim();
  const lower = raw.toLowerCase();

  if (lower.startsWith("[]") || lower.startsWith("[ ]") || lower.startsWith("todo:")) {
    const body = raw.replace(/^(\[\s?\]|todo:)\s*/i, "");
    const task = parseTask(body, now);
    return { type: "task", title: task.title, text: body, url: null, tags: [], areaToken: task.areaToken, task };
  }

  let type: QuickAddType = "note";
  let body = raw;
  if (lower.startsWith("idea:")) {
    type = "idea";
    body = raw.slice(5).trim();
  } else if (lower.startsWith("note:")) {
    body = raw.slice(5).trim();
  }

  const tagRes = collect(TAG_RE, body);
  const areaRes = collect(AREA_RE, tagRes.rest);
  const rest = squash(areaRes.rest);
  const tags = [...new Set(tagRes.tokens.map(slugify).filter(Boolean))];

  const url = isHttpUrl(rest) ? rest : extractFirstUrl(rest);
  if (url && type === "note") type = "link";

  let title = rest;
  if (url) title = squash(rest.replace(url, ""));
  const firstLine = title.split("\n")[0] ?? "";
  return {
    type,
    title: firstLine.slice(0, 300),
    text: rest,
    url,
    tags,
    areaToken: areaRes.tokens[0] ?? null,
    task: null,
  };
}
