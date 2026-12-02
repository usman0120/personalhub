import { beforeAll, describe, expect, it } from "vitest";
import { loadDateParser } from "./quickadd";

beforeAll(() => loadDateParser());
import {
  applyRules, buildItem, cleanTags, dedupeEntries, detectPlatform, extractFirstUrl, findSecrets, getDomain,
  hashUrl, hasSecret, isHttpUrl, matchCondition, normalizeUrl, parseBookmarksHtml, parseCsv, parseQuickAdd,
  parseTask, parseUrlList, SEED_RULES, slugify, truncate,
} from "./index";

describe("normalizeUrl", () => {
  it.each([
    ["https://www.instagram.com/reel/ABC123/?igsh=xyz123", "https://instagram.com/reel/ABC123"],
    ["https://www.linkedin.com/posts/foo-bar?trk=public_post&utm_source=share", "https://linkedin.com/posts/foo-bar"],
    ["https://youtu.be/dQw4w9WgXcQ?si=abcdef", "https://youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=42", "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42"],
    ["https://m.youtube.com/watch?v=abc&feature=shared&si=1", "https://youtube.com/watch?v=abc"],
    ["https://example.com/a/?utm_source=x&utm_medium=y&b=2&a=1#section", "https://example.com/a?a=1&b=2"],
    ["HTTPS://Example.COM:443/Path/", "https://example.com/Path"],
    ["http://example.com:8080/", "http://example.com:8080/"],
    ["https://twitter.com/user/status/1?s=20&t=abc", "https://x.com/user/status/1"],
    ["https://pk.linkedin.com/in/someone", "https://linkedin.com/in/someone"],
    ["https://www.facebook.com/watch?v=1&fbclid=abc", "https://facebook.com/watch?v=1"],
    ["https://old.reddit.com/r/webdev/comments/1/x/?share_id=abc", "https://reddit.com/r/webdev/comments/1/x"],
    ["https://free-for.dev/#/", "https://free-for.dev/"],
    ["https://example.com//double//slash", "https://example.com/double/slash"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it("rejects non-http and garbage", () => {
    expect(normalizeUrl("ftp://x.com")).toBeNull();
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("not a url")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
    expect(normalizeUrl(null)).toBeNull();
  });

  it("hashes consistently and handles null", async () => {
    const a = await hashUrl(normalizeUrl("https://www.example.com/?utm_source=1"));
    const b = await hashUrl(normalizeUrl("https://example.com"));
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashUrl(null)).toBeNull();
  });
});

describe("url helpers", () => {
  it("extracts first URL from share text", () => {
    expect(extractFirstUrl("Check out this post… https://www.linkedin.com/posts/abc?x=1).")).toBe(
      "https://www.linkedin.com/posts/abc?x=1",
    );
    expect(extractFirstUrl("no url here")).toBeNull();
    expect(extractFirstUrl(undefined)).toBeNull();
  });
  it("isHttpUrl / getDomain", () => {
    expect(isHttpUrl("https://a.com")).toBe(true);
    expect(isHttpUrl("mailto:a@b.c")).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
    expect(getDomain("https://www.github.com/x")).toBe("github.com");
    expect(getDomain("nope")).toBeNull();
    expect(getDomain(undefined)).toBeNull();
  });
});

describe("detectPlatform", () => {
  it.each([
    ["https://www.instagram.com/reel/x", "instagram"],
    ["https://instagr.am/p/x", "instagram"],
    ["https://lnkd.in/abc", "linkedin"],
    ["https://www.linkedin.com/jobs/view/1", "linkedin"],
    ["https://fb.watch/abc", "facebook"],
    ["https://vm.tiktok.com/abc", "tiktok"],
    ["https://youtu.be/abc", "youtube"],
    ["https://twitter.com/a", "x"],
    ["https://x.com/a", "x"],
    ["https://gist.github.com/a", "github"],
    ["https://user.github.io", "github"],
    ["https://redd.it/abc", "reddit"],
    ["https://medium.com/@a/b", "medium"],
    ["https://free-for.dev", "web"],
    [null, "other"],
  ])("%s → %s", (url, p) => expect(detectPlatform(url)).toBe(p));
});

describe("parseQuickAdd", () => {
  const now = new Date("2026-11-19T10:00:00");
  it("URL → link with tags and area", () => {
    const r = parseQuickAdd("https://free-for.dev #Free-Tier #hosting @dev", now);
    expect(r.type).toBe("link");
    expect(r.url).toBe("https://free-for.dev");
    expect(r.tags).toEqual(["free-tier", "hosting"]);
    expect(r.areaToken).toBe("dev");
  });
  it("text with URL → link, title is the text", () => {
    const r = parseQuickAdd("Great hosting list https://free-for.dev", now);
    expect(r.type).toBe("link");
    expect(r.title).toBe("Great hosting list");
  });
  it("todo: → task with date and priority", () => {
    const r = parseQuickAdd("todo: submit proposal fri 5pm !1 #PersonalHub", now);
    expect(r.type).toBe("task");
    expect(r.task?.title).toBe("submit proposal");
    expect(r.task?.priority).toBe(1);
    expect(r.task?.projectToken).toBe("PersonalHub");
    expect(r.task?.dueHasTime).toBe(true);
    const due = new Date(r.task!.due!);
    expect(due.getDay()).toBe(5);
    expect(due.getHours()).toBe(17);
  });
  it("[] → task without date", () => {
    const r = parseQuickAdd("[] buy milk", now);
    expect(r.type).toBe("task");
    expect(r.task?.due).toBeNull();
    expect(r.task?.priority).toBe(2);
  });
  it("[ ] with date-only → end of day", () => {
    const r = parseQuickAdd("[ ] pay fees tomorrow !3", now);
    expect(r.task?.dueHasTime).toBe(false);
    expect(new Date(r.task!.due!).getHours()).toBe(23);
    expect(r.task?.priority).toBe(3);
  });
  it("idea: → idea", () => {
    const r = parseQuickAdd("idea: a CLI for invoices #freelance", now);
    expect(r.type).toBe("idea");
    expect(r.title).toBe("a CLI for invoices");
    expect(r.tags).toEqual(["freelance"]);
  });
  it("plain text → note", () => {
    const r = parseQuickAdd("Remember to read about CRDTs\nsecond line", now);
    expect(r.type).toBe("note");
    expect(r.title).toBe("Remember to read about CRDTs");
  });
  it("parseTask with area token", () => {
    const t = parseTask("read chapter 4 @study", now);
    expect(t.areaToken).toBe("study");
    expect(t.title).toBe("read chapter 4");
  });
});

describe("applyRules", () => {
  const rules = SEED_RULES;
  it("github → Dev Resources + github tag", () => {
    const r = applyRules({ domain: "github.com", url: "https://github.com/x", platform: "github" }, rules);
    expect(r.areaId).toBe("dev-resources");
    expect(r.tags).toEqual(["github"]);
    expect(r.rulesApplied).toEqual(["seed-github"]);
  });
  it("subdomain matches domain equals", () => {
    expect(applyRules({ domain: "gist.github.com" }, rules).areaId).toBe("dev-resources");
  });
  it("instagram → reel tag", () => {
    expect(applyRules({ platform: "instagram", domain: "instagram.com" }, rules).tags).toEqual(["reel"]);
  });
  it("linkedin jobs → career + job", () => {
    const r = applyRules({ url: "https://linkedin.com/jobs/view/1", domain: "linkedin.com", platform: "linkedin" }, rules);
    expect(r.areaId).toBe("career");
    expect(r.tags).toContain("job");
  });
  it("*.dev → Dev Resources", () => {
    expect(applyRules({ domain: "react.dev" }, rules).areaId).toBe("dev-resources");
  });
  it("no match → empty", () => {
    const r = applyRules({ domain: "example.com" }, rules);
    expect(r).toEqual({ tags: [], rulesApplied: [] });
  });
  it("later rules override, tags union, disabled skipped, match all", () => {
    const r = applyRules({ title: "React hooks guide", domain: "blog.com", kind: "link", source: "web" }, [
      { id: "b", enabled: true, order: 2, match: "all", conditions: [{ field: "title", op: "contains", value: "react" }, { field: "kind", op: "equals", value: "link" }], actions: { setAreaId: "study", addTags: ["react"], setKind: "note", setStatus: "active", setProjectId: "p1", runAi: false } },
      { id: "a", enabled: true, order: 1, match: "any", conditions: [{ field: "title", op: "startsWith", value: "react" }], actions: { setAreaId: "career", addTags: ["react", "js"] } },
      { id: "c", enabled: false, order: 3, match: "any", conditions: [{ field: "source", op: "equals", value: "web" }], actions: { setAreaId: "x" } },
      { id: "d", enabled: true, order: 4, match: "all", conditions: [{ field: "title", op: "endsWith", value: "nope" }, { field: "source", op: "equals", value: "web" }], actions: { setAreaId: "y" } },
      { id: "e", enabled: true, order: 5, match: "any", conditions: [], actions: { setAreaId: "z" } },
    ]);
    expect(r.rulesApplied).toEqual(["a", "b"]);
    expect(r.areaId).toBe("study");
    expect(r.tags).toEqual(["react", "js"]);
    expect(r).toMatchObject({ kind: "note", status: "active", projectId: "p1", runAi: false });
  });
  it("matchCondition edge cases", () => {
    expect(matchCondition({ domain: "" }, { field: "domain", op: "contains", value: "x" })).toBe(false);
    expect(matchCondition({ platform: "youtube" }, { field: "platform", op: "in", value: "tiktok, youtube" })).toBe(true);
    expect(matchCondition({ title: "abc" }, { field: "title", op: "contains", value: "  " })).toBe(false);
    expect(matchCondition({ text: "Hello" }, { field: "text", op: "endsWith", value: ["LO"] })).toBe(true);
  });
});

describe("secrets", () => {
  it.each([
    "password: abc123",
    "pwd=hunter2",
    "backup codes: 12345678",
    "OTP 123456 code",
    "-----BEGIN RSA PRIVATE KEY-----",
    "sk-abcdefghijklmnopqrstuvwxyz123",
    "AIzaSyA1234567890abcdefghijklmnopqrstuv",
    "ghp_abcdefghijklmnopqrstuvwxyz0123456789",
    "xoxb-123-abc",
    "AKIAABCDEFGHIJKLMNOP",
    "JBSWY3DPEHPK3PXPJBSWY3DP",
    "abandon ability able about above absent absorb abstract absurd abuse access accident",
  ])("flags %s", (t) => expect(hasSecret(t)).toBe(true));
  it("allows normal notes", () => {
    expect(findSecrets("Login via GitHub, 2FA authenticator, Hobby plan. Recovery in Bitwarden.")).toEqual([]);
    expect(findSecrets(null)).toEqual([]);
  });
});

describe("text", () => {
  it("slugify / cleanTags / truncate", () => {
    expect(slugify("Free Tier!")).toBe("free-tier");
    expect(slugify("Café Déjà")).toBe("cafe-deja");
    expect(cleanTags(["A b", "a-b", "", "C"])).toEqual(["a-b", "c"]);
    expect(cleanTags(["a", "b", "c"], 2)).toEqual(["a", "b"]);
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("ab", 4)).toBe("ab");
    expect(truncate(null, 4)).toBe("");
  });
});

describe("import parsers", () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<DL><p>
  <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://github.com/" ADD_DATE="1700000000">GitHub</A>
    <DT><H3>Dev</H3>
    <DL><p>
      <DT><A HREF="https://free-for.dev/" ADD_DATE="1700000001">Free &amp; dev</A>
      <DT><A HREF="javascript:void(0)">bookmarklet</A>
      <DT><A HREF="https://www.github.com/?utm_source=x">GitHub dup</A>
    </DL><p>
  </DL><p>
</DL>`;
  it("parses Netscape HTML with folders", () => {
    const e = parseBookmarksHtml(html);
    expect(e).toHaveLength(3);
    expect(e[0]).toMatchObject({ url: "https://github.com/", title: "GitHub", folderPath: [], addDate: 1700000000000 });
    expect(e[1]).toMatchObject({ title: "Free & dev", folderPath: ["Dev"] });
    const d = dedupeEntries(e);
    expect(d.entries).toHaveLength(2);
    expect(d.duplicatesInFile).toBe(1);
  });
  it("parses url list", () => {
    expect(parseUrlList("https://a.com\nnot\n  https://b.com  \n")).toHaveLength(2);
  });
  it("parses CSV with header and quotes", () => {
    const e = parseCsv('title,url,folder,date\n"Hello, world",https://a.com,Dev/Tools,2024-01-01\nx,notaurl,,\r\n"q ""x""",https://b.com,,\n');
    expect(e).toHaveLength(2);
    expect(e[0]).toMatchObject({ title: "Hello, world", folderPath: ["Dev", "Tools"] });
    expect(e[0]!.addDate).toBeTypeOf("number");
    expect(e[1]!.title).toBe('q "x"');
  });
  it("parses headerless CSV", () => {
    expect(parseCsv("https://a.com,A\nhttps://b.com,B")).toHaveLength(2);
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\nc,d")).toEqual([]);
  });
});

describe("buildItem", () => {
  it("fills link defaults", () => {
    const i = buildItem({ kind: "link", source: "web", url: "https://www.instagram.com/reel/x/?igsh=1" }, 1);
    expect(i).toMatchObject({
      title: "instagram.com", domain: "instagram.com", platform: "instagram", status: "inbox",
      urlNormalized: "https://instagram.com/reel/x", unfurl: { status: "pending" }, capturedAt: 1,
    });
  });
  it("note title from first line, idea stage", () => {
    expect(buildItem({ kind: "note", source: "web", note: "First\nSecond" }).title).toBe("First");
    expect(buildItem({ kind: "idea", source: "web", title: "X" }).idea).toEqual({ stage: "someday" });
    expect(buildItem({ kind: "note", source: "web" }).title).toBe("Untitled");
  });
});

import { resolveTaskModel } from "./aiResolve";
describe("resolveTaskModel (§6.1 smart defaults)", () => {
  const gem = { id: "gemini", type: "gemini" as const, label: "G", hasKey: true };
  const groq = { id: "groq", type: "groq" as const, label: "Q", hasKey: true };
  const none = { summarize: null, classify: null, extract: null, vision: null, chat: null, embed: null };
  it("returns null with no providers", () => {
    expect(resolveTaskModel({ providers: [], taskModels: none }, "chat")).toBeNull();
  });
  it("auto-picks per task with fallback on the other provider", () => {
    const ai = { providers: [gem, groq], taskModels: none };
    expect(resolveTaskModel(ai, "chat")).toMatchObject({ providerId: "groq", source: "auto", fallback: { providerId: "gemini" } });
    expect(resolveTaskModel(ai, "vision")).toMatchObject({ providerId: "gemini", fallback: null });
    expect(resolveTaskModel(ai, "classify")).toMatchObject({ providerId: "gemini", model: "gemini-flash-lite-latest" });
  });
  it("prefers explicit, then classify for text tasks; vision never inherits a groq classify", () => {
    const ai = { providers: [gem, groq], taskModels: { ...none, classify: { providerId: "groq", model: "x" } } };
    expect(resolveTaskModel(ai, "extract")).toMatchObject({ providerId: "groq", model: "x", source: "classify" });
    expect(resolveTaskModel(ai, "vision")).toMatchObject({ providerId: "gemini", source: "auto" });
    expect(resolveTaskModel(ai, "classify")).toMatchObject({ source: "explicit", fallback: { providerId: "gemini" } });
  });
  it("ignores task models pointing at removed providers", () => {
    const ai = { providers: [groq], taskModels: { ...none, chat: { providerId: "gone", model: "m" } } };
    expect(resolveTaskModel(ai, "chat")).toMatchObject({ providerId: "groq", source: "auto" });
  });
});

import { buildBriefing, daysUntil, dueReminders, inQuietHours, renewalAlerts } from "./notify";
describe("reminders and notifications (v1.1 §4)", () => {
  const now = new Date("2026-11-29T10:00:00+05:00"); // Sunday 10:00 Karachi
  it("!remind sets an exact reminder; timed due dates remind at the due time", () => {
    const a = parseTask("call bank !remind 9am tomorrow", now);
    expect(a.title).toBe("call bank");
    expect(new Date(a.remindAt!).getHours()).toBe(9);
    const b = parseTask("standup fri 5pm", now);
    expect(b.remindAt).toBe(b.due);
    expect(parseTask("read book friday", now).remindAt).toBeNull();
    const c = parseTask("pay rent friday !remind", now);
    expect(new Date(c.remindAt!).getHours()).toBe(9);
  });
  const task = (o: Record<string, unknown>) => ({ id: "t", title: "T", status: "todo", due: null, dueHasTime: false, priority: 2, projectId: null, itemId: null, areaId: null, source: "manual", completedAt: null, createdAt: 0, updatedAt: 0, isDeleted: false, deletedAt: null, ...o }) as never;
  it("dueReminders is idempotent via notifiedAt and skips done tasks", () => {
    const t = now.getTime();
    const list = [task({ id: "a", remindAt: t - 1 }), task({ id: "b", remindAt: t - 1, notifiedAt: t }), task({ id: "c", remindAt: t + 60_000 }), task({ id: "d", remindAt: t - 1, status: "done" })];
    expect(dueReminders(list, t).map((x: { id: string }) => x.id)).toEqual(["a"]);
  });
  it("quiet hours cross midnight in the owner's time zone", () => {
    const q = { start: "23:00", end: "07:00" };
    expect(inQuietHours(Date.parse("2026-11-29T23:30:00+05:00"), "Asia/Karachi", q)).toBe(true);
    expect(inQuietHours(Date.parse("2026-11-29T06:59:00+05:00"), "Asia/Karachi", q)).toBe(true);
    expect(inQuietHours(Date.parse("2026-11-29T08:00:00+05:00"), "Asia/Karachi", q)).toBe(false);
    expect(inQuietHours(Date.parse("2026-11-29T23:30:00+05:00"), "Asia/Karachi", null)).toBe(false);
  });
  it("renewals alert at 7 and 1 days; briefing summarises the day", () => {
    const t = now.getTime();
    const acc = (id: string, days: number) => ({ id, service: id, renewalDate: t + days * 86_400_000, status: "active", isDeleted: false }) as never;
    expect(renewalAlerts([acc("a", 7), acc("b", 1), acc("c", 3)], t, "Asia/Karachi").map((r) => r.days)).toEqual([7, 1]);
    expect(daysUntil(t + 86_400_000, t, "Asia/Karachi")).toBe(1);
    const b = buildBriefing({ tasks: [task({ title: "Ship v1.1", due: t + 3_600_000 }), task({ due: t - 2 * 86_400_000 })], inboxCount: 4, accounts: [acc("x", 3)] }, t, "Asia/Karachi");
    expect(b.body).toBe("1 due today: Ship v1.1 · 1 overdue · 4 in Inbox · 1 renewal this week");
  });
});

import { closingSoon, opportunityAlerts } from "./notify";
describe("opportunities (v1.1 §6.4)", () => {
  const now = Date.parse("2026-11-29T10:00:00+05:00");
  const opp = (id: string, days: number, status = "saved") =>
    ({ id, title: id, kind: "opportunity", isDeleted: false, opportunity: { type: "internship", status, deadline: now + days * 86_400_000 } }) as never;
  it("alerts 3 days and 1 day before a deadline, skipping closed ones", () => {
    const out = opportunityAlerts([opp("a", 3), opp("b", 1), opp("c", 2), opp("d", 1, "rejected")], now, "Asia/Karachi");
    expect(out.map((o) => [(o.item as { id: string }).id, o.days])).toEqual([["a", 3], ["b", 1]]);
  });
  it("lists open opportunities closing within 7 days, soonest first", () => {
    expect(closingSoon([opp("x", 6), opp("y", 2), opp("z", 9), opp("w", 1, "closed")], now).map((i) => (i as { id: string }).id)).toEqual(["y", "x"]);
  });
});

import { wordDiff } from "./diff";
describe("wordDiff (v1.1 §6.5)", () => {
  it("marks removed and added words and round-trips both sides", () => {
    const d = wordDiff("I has a apple today", "I have an apple today");
    expect(d.filter((p) => p.type !== "add").map((p) => p.text).join("")).toBe("I has a apple today");
    expect(d.filter((p) => p.type !== "del").map((p) => p.text).join("")).toBe("I have an apple today");
    expect(d.some((p) => p.type === "del" && p.text.includes("has"))).toBe(true);
    expect(wordDiff("same", "same")).toEqual([{ type: "same", text: "same" }]);
  });
});

import { digestDraft, digestFacts } from "./digest";
describe("digest (v1.1 §6.7)", () => {
  const now = Date.parse("2026-11-29T10:00:00+05:00");
  const DAY = 86_400_000;
  const item = (id: string, ago: number, o: Record<string, unknown> = {}) =>
    ({ id, title: id, kind: "link", status: "library", tags: [], areaId: "career", capturedAt: now - ago * DAY, isDeleted: false, ...o }) as never;
  const task = (o: Record<string, unknown>) => ({ id: "t", title: "T", status: "todo", due: null, completedAt: null, isDeleted: false, ...o }) as never;
  const items = [
    item("a", 1, { tags: ["career"] }), item("b", 1, { tags: ["career", "remote"] }), item("c", 3, { status: "inbox" }),
    item("old", 9), item("gone", 1, { isDeleted: true }),
  ];
  const tasks = [task({ id: "d", title: "Apply", due: now + 3_600_000 }), task({ id: "e", status: "done", completedAt: now - DAY })];
  it("day = yesterday only; week = last 7 days; deleted items are ignored", () => {
    const day = digestFacts({ items, tasks, areaName: () => "Career" }, "day", now, "Asia/Karachi");
    expect(day.saved.map((s) => s.id)).toEqual(["a", "b"]);
    expect(day.topTags[0]).toEqual(["career", 2]);
    expect(day.dueToday.map((t) => t.id)).toEqual(["d"]);
    expect(day.done.map((t) => t.id)).toEqual(["e"]);
    const week = digestFacts({ items, tasks }, "week", now, "Asia/Karachi");
    expect(week.saved.map((s) => s.id).sort()).toEqual(["a", "b", "c"]);
    expect(week.inbox).toBe(1);
  });
  it("draft paragraph states the facts in plain words", () => {
    const day = digestFacts({ items, tasks }, "day", now, "Asia/Karachi");
    expect(digestDraft(day)).toBe("You saved 2 items yesterday, mostly about career and remote. You finished 1 task. 1 task is due today. 1 item waits in the Inbox.");
    expect(digestDraft(digestFacts({ items: [], tasks: [] }, "week", now, "UTC"))).toBe("You saved nothing this week.");
  });
});

import { hasOps, matchesOps, parseSearchOps } from "./searchOps";
describe("library search operators (v1.1 §8.4)", () => {
  const base = { id: "1", title: "T", kind: "link", status: "library", tags: ["career", "remote"], areaId: "dev", domain: "www.github.com", url: "https://github.com", note: "", pinned: false, capturedAt: Date.parse("2026-10-15"), isDeleted: false } as never;
  it("parses operators and keeps free text", () => {
    const o = parseSearchOps('react tag:career -tag:old kind:link area:"dev resources" has:file is:pinned before:2026-11-01 hooks foo:bar');
    expect(o.text).toBe("react hooks foo:bar");
    expect(o).toMatchObject({ tags: ["career"], notTags: ["old"], kinds: ["link"], areas: ["dev-resources"], has: ["files"], is: ["pinned"] });
    expect(o.before).toBe(Date.parse("2026-11-01"));
    expect(hasOps(parseSearchOps("just words"))).toBe(false);
  });
  it("matches items by every operator", () => {
    const name = () => "Dev Resources";
    expect(matchesOps(base, parseSearchOps("tag:career domain:github.com area:dev"), name)).toBe(true);
    expect(matchesOps(base, parseSearchOps("area:dev-res"), name)).toBe(true);
    expect(matchesOps(base, parseSearchOps("-tag:remote"), name)).toBe(false);
    expect(matchesOps(base, parseSearchOps("has:files"), name)).toBe(false);
    expect(matchesOps({ ...(base as object), attachments: ["f1"], imageUrl: "https://x/y.png" } as never, parseSearchOps("has:files has:image"), name)).toBe(true);
    expect(matchesOps(base, parseSearchOps("after:2026-11-01"), name)).toBe(false);
    expect(matchesOps(base, parseSearchOps("kind:note"), name)).toBe(false);
  });
});

import { SHORTCUT_SCOPES, SHORTCUTS } from "./shortcuts";
describe("keybinding registry (v1.1 §7)", () => {
  it("every shortcut has keys, a scope with a heading and help text", () => {
    for (const s of SHORTCUTS) {
      expect(s.keys.length, s.id).toBeGreaterThan(0);
      expect(s.help.trim().length, `${s.id} has no help text`).toBeGreaterThan(5);
      expect(SHORTCUT_SCOPES[s.scope], s.id).toBeTruthy();
    }
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
  });
  it("go and inbox shortcuts carry the key their handler listens for, without clashes", () => {
    for (const scope of ["go", "inbox"] as const) {
      const keys = SHORTCUTS.filter((s) => s.scope === scope).map((s) => s.key);
      expect(keys.every(Boolean), scope).toBe(true);
      expect(new Set(keys).size, scope).toBe(keys.length);
    }
    expect(SHORTCUTS.filter((s) => s.scope === "go").every((s) => s.href?.startsWith("/"))).toBe(true);
  });
  it("note: prefix is stripped and type: is an alias of kind:", () => {
    expect(parseQuickAdd("note: buy milk #home").title).toBe("buy milk");
    expect(parseQuickAdd("note: buy milk").type).toBe("note");
    expect(parseSearchOps("type:idea").kinds).toEqual(["idea"]);
  });
});
