/**
 * Help center topics (v1.1 §7). Bodies live in `content/help/<slug>.md`, versioned with the app;
 * a unit test checks that every topic has a file and every file a topic.
 */
export interface HelpTopic { slug: string; title: string; summary: string }

export const HELP_TOPICS: HelpTopic[] = [
  { slug: "getting-started", title: "Getting started", summary: "The capture → inbox → organise → review loop." },
  { slug: "capture", title: "Quick capture syntax", summary: "Prefixes, #tags, @areas, priorities, reminders and natural dates." },
  { slug: "inbox", title: "Inbox triage", summary: "Clear new captures in minutes with the keyboard." },
  { slug: "library", title: "Library and search", summary: "Search, operators, filters, saved views and bulk actions." },
  { slug: "projects", title: "Projects, tasks, ideas and decisions", summary: "Keep a few projects moving and tasks in one place." },
  { slug: "opportunities", title: "Opportunities", summary: "Track jobs, internships and programmes by status and deadline." },
  { slug: "accounts", title: "Accounts registry", summary: "What to store about your accounts, and what never to store." },
  { slug: "ai", title: "AI", summary: "Providers, Smart capture, auto-apply, the Assistant, writing help, privacy and limits." },
  { slug: "rules", title: "Rules", summary: "Deterministic sorting that runs before any AI." },
  { slug: "files", title: "Files and R2", summary: "Attachments, compression, limits and setting up Cloudflare R2." },
  { slug: "notifications", title: "Notifications", summary: "Devices, reminders, the daily briefing and the weekly review." },
  { slug: "mobile", title: "Mobile app (PWA)", summary: "Install on Android and share from Instagram, LinkedIn and Gallery." },
  { slug: "extension", title: "Chrome extension", summary: "Install, connect, save pages and screenshots, work offline." },
  { slug: "api", title: "Capture API", summary: "Send things to your hub from scripts and the HTTP Shortcuts app." },
  { slug: "security", title: "Security", summary: "2FA, recovery codes, sessions, alerts, connected apps and the audit log." },
  { slug: "backups", title: "Import, export, backups and trash", summary: "Bring data in, get it out, and recover from mistakes." },
  { slug: "shortcuts", title: "Keyboard shortcuts", summary: "Every shortcut, generated from the app's keybinding registry." },
  { slug: "troubleshooting", title: "Troubleshooting", summary: "Fixes for the most common problems." },
];

/** Old or short links that point at a topic (empty states, settings pages). */
export const HELP_ALIASES: Record<string, string> = {
  search: "library",
  tasks: "projects",
  "quick-capture": "capture",
  storage: "files",
  data: "backups",
  general: "getting-started",
  areas: "library",
  tags: "library",
  pwa: "mobile",
};

/** Help topic for each Settings section ("Learn more"). */
export const SETTINGS_HELP: Record<string, string> = {
  general: "getting-started",
  areas: "library",
  tags: "library",
  rules: "rules",
  ai: "ai",
  capture: "extension",
  storage: "files",
  notifications: "notifications",
  security: "security",
  data: "backups",
};

export const topicBySlug = (slug: string) => HELP_TOPICS.find((t) => t.slug === (HELP_ALIASES[slug] ?? slug));
